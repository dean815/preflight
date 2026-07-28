import picomatch from 'picomatch';
import { normalizePath } from '../fs/reader';

/**
 * Glob matching for rule attachment and dead-glob detection.
 *
 * Backed by picomatch rather than hand-rolled. The lab teaches a 20-line matcher
 * because writing one is instructive; shipping one is not. `**` vs `**\/`,
 * leading `./`, `{a,b}` expansion and negation are all easy to get confidently
 * wrong, and a wrong answer here means the tool reports the opposite of the
 * truth about which rules attach.
 *
 * `dot: true` is not optional: every path this tool cares about starts with a
 * dot — `.cursor/rules/`, `.claude/`, `.agents/`.
 */

export interface GlobMatcher {
  readonly pattern: string;
  test(path: string): boolean;
}

const OPTIONS: picomatch.PicomatchOptions = {
  // Not optional: every path this tool cares about starts with a dot —
  // .cursor/rules/, .claude/, .agents/. Without this they all silently miss.
  dot: true,
};
// Separator normalisation is handled by normalizePath() on both the pattern and
// the candidate, so picomatch only ever sees POSIX slashes.

/** A matcher that never matches — used when a pattern fails to compile. */
const NEVER: GlobMatcher = { pattern: '', test: () => false };

/**
 * Compile one pattern. Never throws: an unparseable pattern becomes a matcher
 * that matches nothing, which is exactly how the agent would behave.
 */
export function compileGlob(pattern: string): GlobMatcher {
  const cleaned = normalizePath(pattern.trim());
  if (cleaned === '') return NEVER;
  try {
    const isMatch = picomatch(cleaned, OPTIONS);
    return { pattern: cleaned, test: (path: string) => isMatch(normalizePath(path)) };
  } catch {
    return { ...NEVER, pattern: cleaned };
  }
}

export function compileGlobs(patterns: readonly string[]): GlobMatcher[] {
  return patterns.map(compileGlob);
}

/** Does any pattern match this path? */
export function matchesPath(matchers: readonly GlobMatcher[], path: string): boolean {
  return matchers.some((m) => m.test(path));
}

/**
 * How many files in the repository does this pattern match?
 *
 * Zero is the finding: a rule whose glob matches nothing can never attach, and
 * no agent warns you about it. This is the reason `FileReader.list()` returns
 * the whole listing rather than answering queries.
 */
export function countMatches(matcher: GlobMatcher, files: readonly string[]): number {
  let n = 0;
  for (const file of files) if (matcher.test(file)) n += 1;
  return n;
}

/** The patterns that match nothing in this repository. */
export function deadGlobs(
  matchers: readonly GlobMatcher[],
  files: readonly string[],
): string[] {
  return matchers.filter((m) => countMatches(m, files) === 0).map((m) => m.pattern);
}
