import { charDiv4, type TokenCounter } from '../tokens';
import { diag } from '../diagnostics';
import type { Diagnostic, RuleType } from '../types';
import { countFences, parseFrontmatterYaml, splitFrontmatter } from './frontmatter';

// Both types now live in the shared model so other vendors' parsers can produce
// the same shapes. Re-exported because this module is still their public home.
export type { Diagnostic, RuleType };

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
    diagnostics.push(
      diag(
        'multi-frontmatter-body',
        'File contains more than one frontmatter block (concatenated documents). Only the first block is parsed.',
        'Split into separate .mdc files, one rule per file.',
      ),
    );
  }

  const split = splitFrontmatter(contents);
  if (split.kind === 'missing') {
    diagnostics.push(
      diag(
        'missing-frontmatter',
        'No YAML frontmatter found; Cursor treats this as a manual rule.',
        'Add a frontmatter block with alwaysApply, globs, and/or description.',
      ),
    );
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

  const yaml = parseFrontmatterYaml(split.yaml);
  const frontmatter: Record<string, unknown> = yaml.kind === 'ok' ? yaml.value : {};
  const yamlOk = yaml.kind === 'ok';

  if (yaml.kind === 'not-mapping') {
    diagnostics.push(diag('malformed-frontmatter', 'Frontmatter must be a YAML mapping.'));
  } else if (yaml.kind === 'error') {
    diagnostics.push(
      diag(
        'malformed-frontmatter',
        `Malformed YAML frontmatter: ${yaml.message}`,
        'Fix the YAML syntax in the frontmatter block.',
      ),
    );
  }

  if (yamlOk) {
    const skillKeys = SKILL_FIELDS.filter((k) => k in frontmatter);
    if (skillKeys.length > 0) {
      diagnostics.push(
        diag(
          'rule-schema-mismatch',
          `Frontmatter contains SKILL.md fields (${skillKeys.join(', ')}); rule schema allows only ${[...RULE_SCHEMA_KEYS].join(', ')}.`,
          'Move this content to a SKILL.md, or remove the skill-only fields.',
        ),
      );
    }
  }

  const alwaysApply = frontmatter.alwaysApply === true;
  const globs = normalizeGlobs(frontmatter.globs);
  const description = normalizeDescription(frontmatter.description);

  if (globs) {
    for (const glob of globs) {
      if (hasUnbalancedBraces(glob)) {
        diagnostics.push(
          diag(
            'dead-glob-suspect',
            `Glob pattern has unbalanced braces and likely matches nothing: ${JSON.stringify(glob)}`,
            'Check brace expansion ({a,b}) and comma-separated lists — commas inside {} are not list separators.',
          ),
        );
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
    diagnostics.push(
      diag(
        'nondeterministic-heavyweight',
        `Agent-requested rule is ${tokens} tokens (threshold ${heavyweightTokens}); the model may skip loading it.`,
        'Shorten the rule, or switch to alwaysApply / globs so loading is deterministic.',
      ),
    );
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

// Frontmatter splitting, fence counting and YAML parsing now live in
// ./frontmatter.ts — shared with every other markdown-with-frontmatter parser.
