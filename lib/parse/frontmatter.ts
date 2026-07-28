import { parse as parseYaml } from 'yaml';

/**
 * YAML frontmatter handling, shared by every parser that reads a
 * markdown-with-frontmatter file — Cursor `.mdc` rules, `SKILL.md`, Claude Code
 * `.claude/rules/*.md`.
 *
 * Extracted from the `.mdc` parser rather than reimplemented per format: the
 * fence-counting and the "is it actually a mapping" guard are exactly the kind of
 * detail that drifts when it exists in three places.
 */

const FENCE = /^---\s*$/;

export type FrontmatterSplit =
  | { kind: 'present'; yaml: string; body: string }
  | { kind: 'missing'; body: string };

/**
 * Count `---` fences in the whole file.
 *
 * More than two means documents were concatenated: only the first block is ever
 * parsed as frontmatter and the rest arrives as body prose.
 */
export function countFences(contents: string): number {
  let count = 0;
  for (const line of contents.split(/\r?\n/)) {
    if (FENCE.test(line)) count += 1;
  }
  return count;
}

export function splitFrontmatter(contents: string): FrontmatterSplit {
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
    // Opening fence with no closer — treat everything after the first line as
    // attempted YAML; body empty. The caller surfaces the parse failure.
    return { kind: 'present', yaml: lines.slice(1).join('\n'), body: '' };
  }

  return {
    kind: 'present',
    yaml: lines.slice(1, end).join('\n'),
    body: lines.slice(end + 1).join('\n'),
  };
}

export type YamlResult =
  | { kind: 'ok'; value: Record<string, unknown> }
  | { kind: 'not-mapping' }
  | { kind: 'error'; message: string };

/**
 * Parse a frontmatter block. Never throws — a malformed block is an expected
 * input for this tool, not an exception.
 *
 * An empty block parses to `{}` rather than failing: `---\n---` is a valid, if
 * pointless, frontmatter block.
 */
export function parseFrontmatterYaml(yaml: string): YamlResult {
  try {
    const parsed: unknown = parseYaml(yaml);
    if (parsed === null || parsed === undefined) return { kind: 'ok', value: {} };
    if (typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { kind: 'ok', value: parsed as Record<string, unknown> };
    }
    return { kind: 'not-mapping' };
  } catch (err) {
    return { kind: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}
