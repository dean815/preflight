import { diag } from '../diagnostics';
import { dirOf, joinPath, type FileReader } from '../fs/reader';
import { parseMdc } from '../parse/mdc';
import { findImports, resolveImports } from '../parse/imports';
import { parseHooks, scriptPathFrom } from '../parse/hooks';
import { parseMcpJson, parseMcpToml } from '../parse/mcp';
import { parseSkill } from '../parse/skills';
import { runLints } from '../lint';
import { compileGlob } from '../resolve/glob';
import { measure } from '../tokens';
import type {
  Activation,
  ConfigSource,
  Diagnostic,
  RuleType,
  Scope,
  Vendor,
} from '../types';
import { VENDORS } from '../vendors';
import type { InstructionSpec, RuleDirSpec, VendorProfile } from '../vendors/profile';

/**
 * Walk a repository as one particular agent would see it.
 *
 * The walk is the same for every vendor; what differs is the profile driving it.
 * That is the whole design bet — vendor differences are mostly a table, not code.
 */

export interface ScanResult {
  sources: ConfigSource[];
  /** Findings about the repository as a whole rather than about one file. */
  diagnostics: Diagnostic[];
}

function scopeFor(path: string): Scope {
  return dirOf(path) === '' ? 'project' : 'nested';
}

function invocationFor(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  return `@${base.replace(/\.(mdc|md)$/, '')}`;
}

function activationFor(
  type: RuleType,
  globs: string[] | undefined,
  description: string | undefined,
  path: string,
): Activation {
  switch (type) {
    case 'always':
      return { mode: 'always' };
    case 'auto-attached':
      return { mode: 'glob', globs: globs ?? [] };
    case 'agent-requested':
      return { mode: 'model-decided', description: description ?? '' };
    case 'manual':
      return { mode: 'manual', invocation: invocationFor(path) };
  }
}

// ── Instructions ─────────────────────────────────────────────────────────────

function instructionSources(
  vendor: Vendor,
  spec: InstructionSpec,
  files: readonly string[],
  contentsOf: Map<string, string>,
): ConfigSource[] {
  // Group candidate instruction files by the directory they sit in.
  const byDir = new Map<string, string[]>();
  for (const path of files) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (!spec.filenames.includes(name)) continue;
    const dir = dirOf(path);
    if (!spec.nested && dir !== '') continue;
    const list = byDir.get(dir) ?? [];
    list.push(path);
    byDir.set(dir, list);
  }

  // Root first, then deeper — the order they would be concatenated in.
  const dirs = [...byDir.keys()].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

  const chosen: string[] = [];
  for (const dir of dirs) {
    const candidates = byDir.get(dir)!;
    if (spec.perDirectory === 'first-match') {
      // Codex: preference order matters and only one file per directory is read.
      const winner = spec.filenames
        .map((name) => candidates.find((p) => p.endsWith(name)))
        .find((p): p is string => p !== undefined);
      if (winner) chosen.push(winner);
    } else {
      chosen.push(...spec.filenames.flatMap((name) => candidates.filter((p) => p.endsWith(name))));
    }
  }

  let consumedBytes = 0;
  return chosen.map((path) => {
    const contents = contentsOf.get(path) ?? '';
    const m = measure(contents);
    const diagnostics: Diagnostic[] = [];

    // Codex stops adding files once the combined size hits its cap. Everything
    // after that point is dropped without a word.
    let truncatedAtBytes: number | undefined;
    if (spec.maxBytes !== undefined) {
      if (consumedBytes >= spec.maxBytes) {
        truncatedAtBytes = 0;
        diagnostics.push(
          diag(
            'byte-budget-exceeded',
            `${path} is past this agent's ${(spec.maxBytes / 1024).toFixed(0)} KiB instruction budget, which was already full — none of it loads.`,
            'Shorten the instruction files closer to the repository root.',
          ),
        );
      } else if (consumedBytes + m.bytes > spec.maxBytes) {
        truncatedAtBytes = spec.maxBytes - consumedBytes;
        diagnostics.push(
          diag(
            'byte-budget-exceeded',
            `${path} is truncated at ${truncatedAtBytes} of ${m.bytes} bytes by this agent's ${(spec.maxBytes / 1024).toFixed(0)} KiB budget.`,
            'Shorten the instruction files closer to the repository root.',
          ),
        );
      }
      consumedBytes += m.bytes;
    }

    const imports = spec.imports
      ? resolveImports({ fromPath: path, contents, files })
      : [];

    for (const ref of imports) {
      if (ref.external) {
        diagnostics.push(
          diag(
            'import-external-approval-gated',
            `${path} imports ${ref.raw}, which resolves outside the workspace.`,
            'Move the file inside the repository, or expect a one-time approval prompt.',
          ),
        );
      } else if (ref.resolved === null) {
        diagnostics.push(
          diag(
            'import-unresolved',
            `${path} imports ${ref.raw}, which does not exist — it contributes nothing.`,
            'Fix the path, or remove the import.',
          ),
        );
      }
    }

    return {
      id: `${vendor}:${path}`,
      vendor,
      kind: 'instructions',
      scope: scopeFor(path),
      path,
      anchorDir: dirOf(path),
      bytes: m.bytes,
      chars: m.chars,
      tokens: m.tokens,
      activation: { mode: 'always' },
      detail: {
        kind: 'instructions',
        body: contents,
        imports,
        ...(truncatedAtBytes !== undefined ? { truncatedAtBytes } : {}),
      },
      diagnostics,
    };
  });
}

// ── Rules ────────────────────────────────────────────────────────────────────

function ruleSource(
  vendor: Vendor,
  spec: RuleDirSpec,
  path: string,
  contents: string,
): ConfigSource {
  const m = measure(contents);
  const diagnostics: Diagnostic[] = [];

  let type: RuleType = 'manual';
  let globs: string[] | undefined;
  let description: string | undefined;
  let body = contents;

  if (spec.dialect === 'mdc') {
    const parsed = parseMdc(path, contents);
    type = parsed.type;
    globs = parsed.globs;
    description = parsed.description;
    body = parsed.body;
    diagnostics.push(...parsed.diagnostics);

    if (parsed.type === 'manual' && Object.keys(parsed.frontmatter).length > 0) {
      diagnostics.push(
        diag(
          'never-activates',
          `${path} has frontmatter but no alwaysApply, globs or description, so it only loads via ${invocationFor(path)}.`,
          'Add globs to scope it, or alwaysApply: true if it should always load.',
        ),
      );
    }
  } else {
    // `paths:` dialect — Claude Code and Antigravity. No frontmatter means the
    // rule loads at startup rather than on a file match.
    const parsed = parseMdc(path, contents);
    body = parsed.body;
    const paths = parsed.frontmatter.paths;
    const list = Array.isArray(paths)
      ? paths.filter((p): p is string => typeof p === 'string')
      : typeof paths === 'string'
        ? [paths]
        : [];
    if (list.length > 0) {
      type = 'auto-attached';
      globs = list;
    } else {
      type = 'always';
    }
  }

  if (spec.maxChars !== undefined && m.chars > spec.maxChars) {
    diagnostics.push(
      diag(
        'byte-budget-exceeded',
        `${path} is ${m.chars.toLocaleString()} characters; this agent caps a rule at ${spec.maxChars.toLocaleString()} and drops the rest.`,
        'Split the rule into several smaller ones.',
      ),
    );
  }

  return {
    id: `${vendor}:${path}`,
    vendor,
    kind: 'rule',
    scope: 'project',
    // Rule globs are repo-relative regardless of where the rule file sits.
    anchorDir: '',
    path,
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    activation: activationFor(type, globs, description, path),
    detail: { kind: 'rule', ruleType: type, globs, description, body },
    diagnostics,
  };
}

function ignoredRuleSource(
  vendor: Vendor,
  spec: RuleDirSpec,
  path: string,
  contents: string,
): ConfigSource {
  const m = measure(contents);
  return {
    id: `${vendor}:${path}`,
    vendor,
    kind: 'rule',
    scope: 'project',
    path,
    anchorDir: '',
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    activation: { mode: 'manual', invocation: '(never)' },
    detail: { kind: 'rule', ruleType: 'manual', body: contents },
    diagnostics: [
      diag(
        'wrong-extension',
        `${path} is in ${spec.dir}/ but does not end in ${spec.extension}, so it is ignored entirely.`,
        `Rename it to ${spec.extension} and give it YAML frontmatter.`,
      ),
    ],
  };
}

// ── Detected but not parsed ──────────────────────────────────────────────────

function detectedSource(
  vendor: Vendor,
  path: string,
  kind: ConfigSource['kind'],
  label: string,
  contents: string,
): ConfigSource {
  const m = measure(contents);
  const diagnostics: Diagnostic[] = [];

  // Shallow, but typed — the SourceDetail union is what keeps "detected, not
  // parsed" from quietly becoming "parsed badly".
  let detail: ConfigSource['detail'];
  switch (kind) {
    case 'hooks': {
      const parsed = parseHooks(contents);
      if (parsed.malformed) {
        diagnostics.push(
          diag('malformed-frontmatter', `${path} is not valid JSON, so none of its hooks load.`),
        );
      }
      detail = { kind: 'hooks', entries: parsed.entries };
      break;
    }
    case 'mcp': {
      const parsed = path.endsWith('.toml') ? parseMcpToml(contents) : parseMcpJson(contents);
      if (parsed.malformed) {
        diagnostics.push(diag('malformed-frontmatter', `${path} is not valid JSON.`));
      }
      detail = { kind: 'mcp', servers: parsed.servers };
      break;
    }
    case 'skill': {
      const skill = parseSkill(contents);
      detail = {
        kind: 'skill',
        ...(skill.name !== undefined ? { name: skill.name } : {}),
        ...(skill.description !== undefined ? { description: skill.description } : {}),
        modelInvocable: skill.modelInvocable,
      };
      break;
    }
    default:
      detail = { kind: 'settings', detected: true, keys: [] };
      diagnostics.push(
        diag('format-not-parsed', `${label} detected at ${path}. Contents are out of scope for v1.`),
      );
  }

  return {
    id: `${vendor}:${path}`,
    vendor,
    kind,
    scope: scopeFor(path),
    path,
    anchorDir: dirOf(path),
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    activation: { mode: 'always' },
    detail,
    diagnostics,
  };
}

// ── The walk ─────────────────────────────────────────────────────────────────

export async function scanRepo(reader: FileReader, vendor: Vendor): Promise<ScanResult> {
  const profile: VendorProfile = VENDORS[vendor];
  const files = await reader.list();
  const diagnostics: Diagnostic[] = [];
  const sources: ConfigSource[] = [];

  // Read once; several passes need the same contents.
  const contentsOf = new Map<string, string>();
  const load = async (path: string) => {
    if (!contentsOf.has(path)) {
      const c = await reader.read(path);
      contentsOf.set(path, c ?? '');
    }
    return contentsOf.get(path)!;
  };

  for (const path of files) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (profile.instructions.filenames.includes(name)) await load(path);
  }

  sources.push(
    ...instructionSources(vendor, profile.instructions, files, contentsOf),
  );

  for (const spec of profile.ruleDirs) {
    const prefix = `${spec.dir}/`;
    for (const path of files) {
      if (!path.startsWith(prefix)) continue;
      if (path.endsWith(spec.extension)) {
        sources.push(ruleSource(vendor, spec, path, await load(path)));
      } else if (spec.ignoredExtensions?.some((ext) => path.endsWith(ext))) {
        sources.push(ignoredRuleSource(vendor, spec, path, await load(path)));
      }
    }
  }

  for (const spec of profile.detected) {
    const matcher = compileGlob(spec.glob);
    for (const path of files) {
      if (matcher.test(path)) {
        sources.push(detectedSource(vendor, path, spec.kind, spec.label, await load(path)));
      }
    }
  }

  // Hook scripts have to be read before the linter can look inside them — this
  // is the "config can be perfect while the thing it points at is broken" case,
  // and the reason scope grew past config parsing.
  for (const source of sources) {
    if (source.detail.kind !== 'hooks') continue;
    for (const entry of source.detail.entries) {
      const script = entry.command ? scriptPathFrom(entry.command) : null;
      if (script !== null && files.includes(script)) await load(script);
    }
  }

  // Follow the import chain far enough for the depth rule to see past the
  // vendor's limit — one hop beyond, so exceeding it is observable.
  const importSpec = profile.instructions.imports;
  if (importSpec) {
    let frontier = sources
      .filter((s) => s.detail.kind === 'instructions')
      .map((s) => s.path);
    const seen = new Set(frontier);

    for (let depth = 0; depth <= importSpec.maxDepth && frontier.length > 0; depth++) {
      const next: string[] = [];
      for (const path of frontier) {
        const body = contentsOf.get(path);
        if (body === undefined) continue;
        for (const raw of findImports(body)) {
          const resolved = joinPath(dirOf(path), raw);
          if (seen.has(resolved) || !files.includes(resolved)) continue;
          seen.add(resolved);
          await load(resolved);
          next.push(resolved);
        }
      }
      frontier = next;
    }
  }

  // Other vendors' MCP config, so a one-sided surface can be reported.
  for (const path of ['.cursor/mcp.json', '.mcp.json', '.agents/mcp_config.json', '.codex/config.toml']) {
    if (files.includes(path)) await load(path);
  }

  diagnostics.push(...crossVendorFindings(profile, files, contentsOf));
  diagnostics.push(
    ...runLints({ vendor, profile, sources, files, contents: contentsOf }),
  );

  return { sources, diagnostics };
}

/**
 * Findings about the repository as a whole.
 *
 * The headline one: AGENTS.md has become a cross-vendor convention, but Claude
 * Code does not read it. A repo that standardised on AGENTS.md hands Claude Code
 * nothing, with no error anywhere — and the fix is one line.
 */
function crossVendorFindings(
  profile: VendorProfile,
  files: readonly string[],
  contentsOf: Map<string, string>,
): Diagnostic[] {
  const out: Diagnostic[] = [];

  const readsAgentsMd = profile.instructions.filenames.includes('AGENTS.md');
  const hasAgentsMd = files.some((f) => f === 'AGENTS.md' || f.endsWith('/AGENTS.md'));

  if (hasAgentsMd && !readsAgentsMd) {
    // The documented workaround is a CLAUDE.md that imports it. If that is
    // already in place, there is nothing to report.
    //
    // Uses findImports rather than a plain regex so an @AGENTS.md shown inside
    // a code fence — documentation about the workaround rather than the
    // workaround itself — does not count as a bridge.
    const bridged = profile.instructions.filenames.some((name) => {
      const contents = contentsOf.get(name);
      return contents !== undefined && findImports(contents).includes('AGENTS.md');
    });

    if (!bridged) {
      out.push(
        diag(
          'agents-md-not-read-by-vendor',
          `This repository has an AGENTS.md, but ${profile.label} reads ${profile.instructions.filenames.join(' and ')} instead — none of it loads.`,
          `Add a ${profile.instructions.filenames[0]} containing "@AGENTS.md", or symlink it.`,
        ),
      );
    }
  }

  if (profile.confidence === 'unknown') {
    const present = profile.instructions.filenames.filter((name) => files.includes(name));
    if (present.length > 1) {
      out.push(
        diag(
          'precedence-unknown',
          `${profile.label} reads both ${present.join(' and ')}, and does not document which wins when they conflict.`,
          'Keep the two files from disagreeing, rather than relying on an order that is not specified.',
        ),
      );
    }
  }

  return out;
}
