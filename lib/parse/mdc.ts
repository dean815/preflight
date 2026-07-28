import { parse as parseYaml } from 'yaml';
import { charDiv4, type TokenCounter } from '../tokens';

export type RuleType =
  | 'always'
  | 'auto-attached'
  | 'agent-requested'
  | 'manual';

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  fix?: string;
}

export interface ParsedMdc {
  path: string;
  frontmatter: Record<string, unknown>;
  body: string;
  type: RuleType;
  globs: string[] | undefined;
  description: string | undefined;
  tokens: number;
  diagnostics: Diagnostic[];
}

export interface ParseMdcOptions {
  counter?: TokenCounter;
  /** Token threshold for nondeterministic-heavyweight (default 2000). */
  heavyweightTokens?: number;
}

const SKILL_FIELDS = ['name', 'paths', 'disable-model-invocation'] as const;
const RULE_SCHEMA_KEYS = new Set(['alwaysApply', 'description', 'globs']);
const FENCE = /^---\s*$/;

/**
 * Parse a Cursor `.mdc` rule file from its contents.
 * Never throws — malformed input becomes diagnostics.
 */
export function parseMdc(
  path: string,
  contents: string,
  options: ParseMdcOptions = {},
): ParsedMdc {
  const counter = options.counter ?? charDiv4;
  const heavyweightTokens = options.heavyweightTokens ?? 2000;
  const diagnostics: Diagnostic[] = [];
  const tokens = counter.count(contents);

  const fenceCount = countFences(contents);
  if (fenceCount > 2) {
    diagnostics.push({
      severity: 'warning',
      code: 'multi-frontmatter-body',
      message:
        'File contains more than one frontmatter block (concatenated documents). Only the first block is parsed.',
      fix: 'Split into separate .mdc files, one rule per file.',
    });
  }

  const split = splitFrontmatter(contents);
  if (split.kind === 'missing') {
    diagnostics.push({
      severity: 'warning',
      code: 'missing-frontmatter',
      message: 'No YAML frontmatter found; Cursor treats this as a manual rule.',
      fix: 'Add a frontmatter block with alwaysApply, globs, and/or description.',
    });
    return {
      path,
      frontmatter: {},
      body: split.body,
      type: 'manual',
      globs: undefined,
      description: undefined,
      tokens,
      diagnostics,
    };
  }

  let frontmatter: Record<string, unknown> = {};
  let yamlOk = true;
  try {
    const parsed: unknown = parseYaml(split.yaml);
    if (parsed === null || parsed === undefined) {
      frontmatter = {};
    } else if (typeof parsed === 'object' && !Array.isArray(parsed)) {
      frontmatter = parsed as Record<string, unknown>;
    } else {
      yamlOk = false;
      diagnostics.push({
        severity: 'error',
        code: 'malformed-frontmatter',
        message: 'Frontmatter must be a YAML mapping.',
      });
      frontmatter = {};
    }
  } catch (err) {
    yamlOk = false;
    const detail = err instanceof Error ? err.message : String(err);
    diagnostics.push({
      severity: 'error',
      code: 'malformed-frontmatter',
      message: `Malformed YAML frontmatter: ${detail}`,
      fix: 'Fix the YAML syntax in the frontmatter block.',
    });
    frontmatter = {};
  }

  if (yamlOk) {
    const skillKeys = SKILL_FIELDS.filter((k) => k in frontmatter);
    if (skillKeys.length > 0) {
      diagnostics.push({
        severity: 'warning',
        code: 'rule-schema-mismatch',
        message: `Frontmatter contains SKILL.md fields (${skillKeys.join(', ')}); rule schema allows only ${[...RULE_SCHEMA_KEYS].join(', ')}.`,
        fix: 'Move this content to a SKILL.md, or remove the skill-only fields.',
      });
    }
  }

  const alwaysApply = frontmatter.alwaysApply === true;
  const globs = normalizeGlobs(frontmatter.globs);
  const description = normalizeDescription(frontmatter.description);

  if (globs) {
    for (const glob of globs) {
      if (hasUnbalancedBraces(glob)) {
        diagnostics.push({
          severity: 'warning',
          code: 'dead-glob-suspect',
          message: `Glob pattern has unbalanced braces and likely matches nothing: ${JSON.stringify(glob)}`,
          fix: 'Check brace expansion ({a,b}) and comma-separated lists — commas inside {} are not list separators.',
        });
      }
    }
  }

  const type = classify(alwaysApply, globs, description);

  // When alwaysApply wins, globs and description are ignored for attachment.
  const effectiveGlobs =
    type === 'auto-attached' ? globs : undefined;
  const effectiveDescription =
    type === 'agent-requested' ? description : undefined;

  if (type === 'agent-requested' && tokens > heavyweightTokens) {
    diagnostics.push({
      severity: 'warning',
      code: 'nondeterministic-heavyweight',
      message: `Agent-requested rule is ${tokens} tokens (threshold ${heavyweightTokens}); the model may skip loading it.`,
      fix: 'Shorten the rule, or switch to alwaysApply / globs so loading is deterministic.',
    });
  }

  return {
    path,
    frontmatter,
    body: split.body,
    type,
    globs: effectiveGlobs,
    description: effectiveDescription,
    tokens,
    diagnostics,
  };
}

function classify(
  alwaysApply: boolean,
  globs: string[] | undefined,
  description: string | undefined,
): RuleType {
  if (alwaysApply) return 'always';
  if (globs && globs.length > 0) return 'auto-attached';
  if (description !== undefined) return 'agent-requested';
  return 'manual';
}

function normalizeGlobs(value: unknown): string[] | undefined {
  if (typeof value === 'string') {
    const parts = splitCommaGlobs(value);
    return parts.length > 0 ? parts : undefined;
  }
  if (Array.isArray(value)) {
    const strings = value.filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    return strings.length > 0 ? strings : undefined;
  }
  return undefined;
}

/** Cursor accepts `globs: a, b` as two patterns in a single YAML string. */
function splitCommaGlobs(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;

  for (const ch of value) {
    if (ch === '{') {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === '}') {
      // Unbalanced closing brace: stay at depth 0, do not throw.
      if (depth > 0) depth -= 1;
      current += ch;
      continue;
    }
    if (ch === ',' && depth === 0) {
      const trimmed = current.trim();
      if (trimmed.length > 0) parts.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }

  const trimmed = current.trim();
  if (trimmed.length > 0) parts.push(trimmed);
  return parts;
}

function hasUnbalancedBraces(glob: string): boolean {
  let depth = 0;
  for (const ch of glob) {
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      if (depth === 0) return true;
      depth -= 1;
    }
  }
  return depth !== 0;
}

function normalizeDescription(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value;
  return undefined;
}

function countFences(contents: string): number {
  let count = 0;
  for (const line of contents.split(/\r?\n/)) {
    if (FENCE.test(line)) count += 1;
  }
  return count;
}

type FrontmatterSplit =
  | { kind: 'present'; yaml: string; body: string }
  | { kind: 'missing'; body: string };

function splitFrontmatter(contents: string): FrontmatterSplit {
  const lines = contents.split(/\r?\n/);
  if (lines.length === 0 || !FENCE.test(lines[0] ?? '')) {
    return { kind: 'missing', body: contents };
  }

  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (FENCE.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }

  if (end === -1) {
    // Opening fence with no closer — treat whole file after first line as
    // attempted YAML; body empty. Caller will get a YAML parse diagnostic.
    return {
      kind: 'present',
      yaml: lines.slice(1).join('\n'),
      body: '',
    };
  }

  return {
    kind: 'present',
    yaml: lines.slice(1, end).join('\n'),
    body: lines.slice(end + 1).join('\n'),
  };
}
