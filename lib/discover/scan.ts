import { diag } from '../diagnostics';
import { dirOf, type FileReader } from '../fs/reader';
import { parseMdc } from '../parse/mdc';
import { measure } from '../tokens';
import type { Activation, ConfigSource, Diagnostic, RuleType } from '../types';

/**
 * Walk a repository and produce every config source an agent would see.
 *
 * Cursor only for now. Phase D moves the "where do files live" knowledge into
 * declarative vendor profiles so the same walk serves all four agents; the shape
 * it produces — `ConfigSource[]` — does not change when that happens, which is
 * the point of having settled the model first.
 */

const RULES_DIR = '.cursor/rules/';

/** `@rule-name` — how a manual rule is invoked. */
function invocationFor(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  return `@${base.replace(/\.mdc$/, '')}`;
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

function ruleSource(path: string, contents: string): ConfigSource {
  const parsed = parseMdc(path, contents);
  const m = measure(contents);
  const diagnostics: Diagnostic[] = [...parsed.diagnostics];

  // No activation condition at all — it can only ever load if named by hand.
  if (parsed.type === 'manual' && Object.keys(parsed.frontmatter).length > 0) {
    diagnostics.push(
      diag(
        'never-activates',
        `${path} has frontmatter but no alwaysApply, globs or description, so it only loads via ${invocationFor(path)}.`,
        'Add globs to scope it, or alwaysApply: true if it should always load.',
      ),
    );
  }

  return {
    id: `cursor:${path}`,
    vendor: 'cursor',
    kind: 'rule',
    scope: 'project',
    path,
    // Cursor rule globs are repo-relative regardless of where the rule sits.
    anchorDir: '',
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    activation: activationFor(parsed.type, parsed.globs, parsed.description, path),
    detail: {
      kind: 'rule',
      ruleType: parsed.type,
      globs: parsed.globs,
      description: parsed.description,
      body: parsed.body,
    },
    diagnostics,
  };
}

/** A `.md` sitting in the rules directory: valid-looking, and never loaded. */
function ignoredRuleSource(path: string, contents: string): ConfigSource {
  const m = measure(contents);
  return {
    id: `cursor:${path}`,
    vendor: 'cursor',
    kind: 'rule',
    scope: 'project',
    path,
    anchorDir: '',
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    // It cannot activate at all, so it is manual with an invocation nothing uses.
    activation: { mode: 'manual', invocation: '(never)' },
    detail: { kind: 'rule', ruleType: 'manual', body: contents },
    diagnostics: [
      diag(
        'wrong-extension',
        `${path} is in .cursor/rules/ but has a .md extension, so Cursor ignores it entirely.`,
        'Rename it to .mdc and give it YAML frontmatter.',
      ),
    ],
  };
}

function instructionsSource(path: string, contents: string): ConfigSource {
  const m = measure(contents);
  const nested = dirOf(path) !== '';
  return {
    id: `cursor:${path}`,
    vendor: 'cursor',
    kind: 'instructions',
    scope: nested ? 'nested' : 'project',
    path,
    anchorDir: dirOf(path),
    bytes: m.bytes,
    chars: m.chars,
    tokens: m.tokens,
    activation: { mode: 'always' },
    detail: { kind: 'instructions', body: contents, imports: [] },
    diagnostics: [],
  };
}

export async function scanCursor(reader: FileReader): Promise<ConfigSource[]> {
  const files = await reader.list();
  const sources: ConfigSource[] = [];

  for (const path of files) {
    const inRules = path.startsWith(RULES_DIR);

    if (inRules && path.endsWith('.mdc')) {
      const contents = await reader.read(path);
      if (contents !== null) sources.push(ruleSource(path, contents));
      continue;
    }

    if (inRules && path.endsWith('.md')) {
      const contents = await reader.read(path);
      if (contents !== null) sources.push(ignoredRuleSource(path, contents));
      continue;
    }

    // AGENTS.md at the root or in any subdirectory — nesting is part of the
    // agents.md spec, and the closest file to the edited file wins.
    if (path === 'AGENTS.md' || path.endsWith('/AGENTS.md')) {
      const contents = await reader.read(path);
      if (contents !== null) sources.push(instructionsSource(path, contents));
    }
  }

  return sources;
}
