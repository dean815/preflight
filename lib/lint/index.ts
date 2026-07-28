import { diag } from '../diagnostics';
import { dirOf, joinPath } from '../fs/reader';
import { parseHooks, SECURITY_EVENTS, scriptPathFrom } from '../parse/hooks';
import { parseMcpJson } from '../parse/mcp';
import { parseSkill, skillFolderName } from '../parse/skills';
import { findImports, IMPORT_MAX_DEPTH } from '../parse/imports';
import type { ConfigSource, Diagnostic, Vendor } from '../types';
import type { VendorProfile } from '../vendors/profile';

/**
 * Rules that need more than one file to reach a verdict.
 *
 * Everything derivable from a single file's contents is emitted by its parser.
 * What lives here needs the repository: a hook's script body, a second vendor's
 * MCP config, a skill's parent directory, an import chain.
 */

export interface LintContext {
  vendor: Vendor;
  profile: VendorProfile;
  sources: readonly ConfigSource[];
  files: readonly string[];
  contents: ReadonlyMap<string, string>;
}

export interface LintRule {
  id: string;
  run(ctx: LintContext): Diagnostic[];
}

// ─────────────────────────────────────────────────────────────────────────────
// hook-cwd-assumption
//
// The rule this tool exists for.
//
// A hook that resolves workspace paths from process.cwd() is wrong whenever it
// runs user-scoped, because the working directory is the agent's config
// directory rather than the project. The hook still exits 0 and still returns
// well-formed JSON, so no fail-open safeguard engages and nothing surfaces —
// it just injects confidently wrong context into every session.
//
// Found in the wild in a widely-used framework, where three scripts did exactly
// this while the correct value sat unused in their own input payload.
// ─────────────────────────────────────────────────────────────────────────────

const CWD_IN_PATH = [
  /path\s*\.\s*(join|resolve)\s*\(\s*process\s*\.\s*cwd\s*\(\s*\)/,
  /\b(join|resolve)\s*\(\s*process\s*\.\s*cwd\s*\(\s*\)/,
  /\$\{\s*process\s*\.\s*cwd\s*\(\s*\)\s*\}/,
  /process\s*\.\s*cwd\s*\(\s*\)\s*\+/,
  /\bcd\s+"?\$\(\s*pwd\s*\)/,
];

/** Names a hook payload uses for the real workspace root. */
const WORKSPACE_HINT = /workspace_roots|workspacePaths|CURSOR_PROJECT_DIR|CLAUDE_PROJECT_DIR/;

const hookCwdAssumption: LintRule = {
  id: 'hook-cwd-assumption',
  run(ctx) {
    const out: Diagnostic[] = [];

    for (const [path, body] of ctx.contents) {
      if (!/\.(js|mjs|cjs|ts|sh|bash|py)$/.test(path)) continue;
      if (!CWD_IN_PATH.some((re) => re.test(body))) continue;

      // If the script also names a workspace variable it is receiving the right
      // value and discarding it, which makes this a one-line fix rather than a
      // design problem — worth saying, because it changes what the reader does.
      const hasWorkspace = WORKSPACE_HINT.test(body);

      out.push(
        diag(
          'hook-cwd-assumption',
          `${path} builds a path from process.cwd(). User-scoped hooks run from the agent's config directory, not the workspace, so this resolves somewhere that does not exist${
            hasWorkspace ? ' — and the script already receives the workspace root it needs' : ''
          }.`,
          hasWorkspace
            ? 'Use the workspace root from the hook payload instead of process.cwd().'
            : 'Resolve paths from the workspace root supplied in the hook input.',
        ),
      );
    }

    return out;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

const hookConfiguration: LintRule = {
  id: 'hook-configuration',
  run(ctx) {
    const out: Diagnostic[] = [];

    for (const source of ctx.sources) {
      if (source.kind !== 'hooks') continue;
      const raw = ctx.contents.get(source.path);
      if (raw === undefined) continue;

      const { entries } = parseHooks(raw);

      for (const entry of entries) {
        if (SECURITY_EVENTS.has(entry.event) && entry.failClosed !== true) {
          out.push(
            diag(
              'hook-no-failclosed',
              `${source.path}: the ${entry.event} hook does not set failClosed, so if it errors the action proceeds anyway.`,
              'Add "failClosed": true to anything enforcing a policy.',
            ),
          );
        }

        const script = entry.command ? scriptPathFrom(entry.command) : null;
        if (script !== null && !ctx.files.includes(script)) {
          out.push(
            diag(
              'hook-script-missing',
              `${source.path}: the ${entry.event} hook runs ${script}, which is not in this repository.`,
              'Commit the script, or point the hook at one that exists.',
            ),
          );
        }
      }
    }

    return out;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

/** Where each vendor keeps MCP config, for gap detection across a single repo. */
const MCP_LOCATIONS: Record<Vendor, string[]> = {
  cursor: ['.cursor/mcp.json'],
  'claude-code': ['.mcp.json'],
  codex: ['.codex/config.toml'],
  antigravity: ['.agents/mcp_config.json'],
};

const mcpSurfaceGap: LintRule = {
  id: 'mcp-surface-gap',
  run(ctx) {
    const mine = MCP_LOCATIONS[ctx.vendor].filter((p) => ctx.files.includes(p));

    const countServers = (path: string): number => {
      const raw = ctx.contents.get(path);
      if (raw === undefined) return 0;
      return path.endsWith('.json') ? parseMcpJson(raw).servers.length : 0;
    };

    const myServers = mine.reduce((n, p) => n + countServers(p), 0);
    if (myServers > 0) return [];

    // Some other agent in this repo has servers configured and this one does not.
    const elsewhere = (Object.entries(MCP_LOCATIONS) as [Vendor, string[]][])
      .filter(([vendor]) => vendor !== ctx.vendor)
      .flatMap(([vendor, paths]) =>
        paths
          .filter((p) => ctx.files.includes(p) && countServers(p) > 0)
          .map((p) => ({ vendor, path: p, count: countServers(p) })),
      );

    if (elsewhere.length === 0) return [];

    return [
      diag(
        'mcp-surface-gap',
        `${elsewhere.map((e) => `${e.path} configures ${e.count} MCP server${e.count === 1 ? '' : 's'}`).join('; ')}, but ${ctx.profile.label} has none — any workflow depending on those tools loses them here.`,
        `Mirror the servers into ${MCP_LOCATIONS[ctx.vendor][0]}.`,
      ),
    ];
  },
};

// ─────────────────────────────────────────────────────────────────────────────

const skillNaming: LintRule = {
  id: 'skill-naming',
  run(ctx) {
    const out: Diagnostic[] = [];

    for (const source of ctx.sources) {
      if (source.kind !== 'skill') continue;
      const raw = ctx.contents.get(source.path);
      if (raw === undefined) continue;

      const skill = parseSkill(raw);
      const folder = skillFolderName(source.path);

      // Cursor requires the frontmatter name to equal the parent directory.
      if (ctx.vendor === 'cursor' && skill.name && folder && skill.name !== folder) {
        out.push(
          diag(
            'skill-name-folder-mismatch',
            `${source.path} declares name "${skill.name}" but sits in "${folder}/". Cursor requires them to match.`,
            `Rename the folder to "${skill.name}", or the name field to "${folder}".`,
          ),
        );
      }
    }

    return out;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

const importDepth: LintRule = {
  id: 'import-depth',
  run(ctx) {
    const spec = ctx.profile.instructions.imports;
    if (!spec) return [];

    const out: Diagnostic[] = [];
    const known = new Set(ctx.files);

    for (const source of ctx.sources) {
      if (source.detail.kind !== 'instructions') continue;

      // Walk the chain breadth-first until it exceeds the vendor's hop limit.
      let frontier = [source.path];
      const visited = new Set(frontier);

      for (let depth = 1; depth <= spec.maxDepth + 1; depth++) {
        const next: string[] = [];
        for (const path of frontier) {
          const body = ctx.contents.get(path);
          if (body === undefined) continue;
          for (const raw of findImports(body)) {
            const resolved = joinPath(dirOf(path), raw);
            if (!known.has(resolved) || visited.has(resolved)) continue;
            visited.add(resolved);
            next.push(resolved);
          }
        }
        if (next.length === 0) break;

        if (depth > spec.maxDepth) {
          out.push(
            diag(
              'import-depth-exceeded',
              `${source.path} reaches ${next.join(', ')} at ${depth} hops; this agent stops following imports after ${spec.maxDepth}.`,
              'Flatten the chain, or import the deeper file directly.',
            ),
          );
          break;
        }
        frontier = next;
      }
    }

    return out;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const RULES: readonly LintRule[] = [
  hookCwdAssumption,
  hookConfiguration,
  mcpSurfaceGap,
  skillNaming,
  importDepth,
];

export function runLints(ctx: LintContext): Diagnostic[] {
  return RULES.flatMap((rule) => rule.run(ctx));
}
