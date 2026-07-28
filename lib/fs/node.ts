/* eslint-disable no-restricted-imports -- the single, deliberate exception */
import { readFile, readdir, stat as fsStat, realpath } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

import { type FileReader, normalizePath } from './reader';

/**
 * The only file in `lib/` allowed to import `node:fs`.
 *
 * Everything else works through the FileReader port, which is what lets the whole
 * library run unchanged in a browser. This implementation exists for the CLI.
 *
 * The eslint boundary rule and `boundary.test.ts` both carve out exactly this
 * path — if the exception spreads, both will say so.
 */

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.vercel',
]);

export interface NodeReaderOptions {
  /** Stop after this many files. Guards against scanning a home directory. */
  maxFiles?: number;
  /** Skip files larger than this. Nothing useful to us is 2 MB of config. */
  maxFileBytes?: number;
}

export class NodeReader implements FileReader {
  private readonly root: string;
  private readonly maxFiles: number;
  private readonly maxFileBytes: number;
  private cached: string[] | null = null;

  constructor(root: string, options: NodeReaderOptions = {}) {
    this.root = resolve(root);
    this.maxFiles = options.maxFiles ?? 20_000;
    this.maxFileBytes = options.maxFileBytes ?? 2_000_000;
  }

  async list(): Promise<string[]> {
    if (this.cached) return this.cached;
    const found: string[] = [];
    await this.walk(this.root, found);
    this.cached = found.sort();
    return this.cached;
  }

  private async walk(dir: string, out: string[]): Promise<void> {
    if (out.length >= this.maxFiles) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return; // unreadable directory is not an error, it is just empty to us
    }
    for (const entry of entries) {
      if (out.length >= this.maxFiles) return;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await this.walk(full, out);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        // A symlink must not be a way out of the root.
        if (entry.isSymbolicLink() && !(await this.withinRoot(full))) continue;
        out.push(normalizePath(relative(this.root, full).split(sep).join('/')));
      }
    }
  }

  private async withinRoot(path: string): Promise<boolean> {
    try {
      const real = await realpath(path);
      return real === this.root || real.startsWith(this.root + sep);
    } catch {
      return false;
    }
  }

  private safeAbsolute(path: string): string | null {
    const abs = resolve(this.root, normalizePath(path));
    if (abs !== this.root && !abs.startsWith(this.root + sep)) return null;
    return abs;
  }

  async read(path: string): Promise<string | null> {
    const abs = this.safeAbsolute(path);
    if (!abs) return null;
    try {
      const info = await fsStat(abs);
      if (!info.isFile() || info.size > this.maxFileBytes) return null;
      return await readFile(abs, 'utf8');
    } catch {
      return null;
    }
  }

  async stat(path: string): Promise<{ bytes: number } | null> {
    const abs = this.safeAbsolute(path);
    if (!abs) return null;
    try {
      const info = await fsStat(abs);
      return info.isFile() ? { bytes: info.size } : null;
    } catch {
      return null;
    }
  }
}
