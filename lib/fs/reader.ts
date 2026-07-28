/**
 * The only way `lib/` touches a filesystem.
 *
 * `list()` returns the whole listing rather than answering glob queries. Dead-glob
 * detection ("does this pattern match anything?"), nested-AGENTS.md discovery and
 * Codex's directory walk all fall out of one sorted array — and none of them are
 * expressible as an on-demand query without a second, worse interface.
 *
 * Keeping glob matching out of here matters: glob semantics are the thing most
 * likely to be subtly wrong, so they belong in `lib/resolve/glob.ts` under test,
 * not buried behind an I/O port.
 *
 * Every method is async in every implementation, including the in-memory one. If
 * memory were sync and node async, every consumer would fork.
 */
export interface FileReader {
  /** Every file path. POSIX separators, repo-relative, no leading `./`, sorted. */
  list(): Promise<string[]>;
  /** File contents, or null when it does not exist. Never throws. */
  read(path: string): Promise<string | null>;
  /** Size in bytes, or null when it does not exist. Never throws. */
  stat(path: string): Promise<{ bytes: number } | null>;
}

/** Normalise to the form `list()` promises: POSIX, no `./`, no leading slash. */
export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/** The directory portion of a repo-relative path, or '' at the root. */
export function dirOf(path: string): string {
  const i = normalizePath(path).lastIndexOf('/');
  return i === -1 ? '' : normalizePath(path).slice(0, i);
}

/** Join repo-relative segments, tolerating empty parts and `..`. */
export function joinPath(...parts: string[]): string {
  const segments: string[] = [];
  for (const part of parts.join('/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') segments.pop();
    else segments.push(part);
  }
  return segments.join('/');
}
