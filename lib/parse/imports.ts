import { dirOf, joinPath, normalizePath } from '../fs/reader';
import type { ImportRef } from '../types';

/**
 * `@path` imports in Claude Code instruction files.
 *
 * Three details decide whether this is right:
 *   - paths resolve relative to the file containing the import, not the cwd
 *   - code spans and fenced blocks are skipped, so `@example` in backticks is
 *     literal text rather than an import
 *   - the chain stops after 4 hops
 *
 * Getting the first one wrong is the interesting failure: a CLAUDE.md whose
 * body is mostly `@`-imports resolves to almost nothing if you anchor at the
 * repo root instead of the file, and the reader sees an empty context with no
 * error.
 */

const MAX_DEPTH = 4;

/** `@` followed by a path-ish token. Stops at whitespace or common punctuation. */
const IMPORT = /(^|[\s(])@([A-Za-z0-9._~\-/][^\s)`'"]*)/g;

/**
 * Blank out fenced blocks and inline code spans so their contents are never
 * scanned. Replaced with spaces rather than removed to keep offsets stable.
 */
function maskCode(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (m) => ' '.repeat(m.length))
    .replace(/~~~[\s\S]*?~~~/g, (m) => ' '.repeat(m.length))
    .replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
}

/** Find the raw `@path` references in one file. */
export function findImports(contents: string): string[] {
  const masked = maskCode(contents);
  const found: string[] = [];
  for (const match of masked.matchAll(IMPORT)) {
    const target = match[2];
    if (target) found.push(target);
  }
  return found;
}

export interface ResolveImportsInput {
  /** Path of the file whose imports we are resolving. */
  fromPath: string;
  contents: string;
  /** Every path in the repository. */
  files: readonly string[];
  depth?: number;
}

/**
 * Resolve one file's imports one level deep. Callers walk the chain themselves
 * so they can stop, dedupe, or report cycles as they prefer.
 */
export function resolveImports(input: ResolveImportsInput): ImportRef[] {
  const depth = input.depth ?? 1;
  const base = dirOf(input.fromPath);
  const known = new Set(input.files.map(normalizePath));

  return findImports(input.contents).map((raw) => {
    // A leading slash or ~ means it is not repo-relative, so we cannot see it.
    const external = raw.startsWith('/') || raw.startsWith('~');
    const resolved = external ? null : joinPath(base, raw);

    return {
      raw: `@${raw}`,
      resolved: resolved !== null && known.has(resolved) ? resolved : null,
      depth,
      external,
    };
  });
}

export { MAX_DEPTH as IMPORT_MAX_DEPTH };
