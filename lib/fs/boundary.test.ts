import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `lib/` must stay free of filesystem, React and Next imports so it runs
 * unchanged in a browser and can be reused by a CLI.
 *
 * This duplicates the eslint `no-restricted-imports` rule on purpose. The eslint
 * config can be edited, disabled inline, or quietly stop covering a new
 * directory; a test that reads the source cannot. Belt and braces on the one
 * constraint the architecture depends on.
 */

const LIB = join(fileURLToPath(new URL('../..', import.meta.url)), 'lib');

/** The single deliberate exception — the CLI's filesystem implementation. */
const ALLOWED_FS_IMPORTS = new Set(['lib/fs/node.ts']);

const BANNED = [
  { pattern: /from\s+['"](node:)?fs(\/promises)?['"]/, label: 'fs' },
  { pattern: /from\s+['"](node:)?path['"]/, label: 'path' },
  { pattern: /from\s+['"]react['"]/, label: 'react' },
  { pattern: /from\s+['"]next\//, label: 'next' },
];

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) acc.push(full);
  }
  return acc;
}

describe('lib/ import boundary', () => {
  it('keeps fs, path, react and next out of lib/', () => {
    const violations: string[] = [];

    for (const file of sourceFiles(LIB)) {
      const rel = file.slice(file.indexOf('lib/'));
      const source = readFileSync(file, 'utf8');

      for (const { pattern, label } of BANNED) {
        if (!pattern.test(source)) continue;
        if ((label === 'fs' || label === 'path') && ALLOWED_FS_IMPORTS.has(rel)) continue;
        violations.push(`${rel} imports ${label}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('has exactly one file carrying the filesystem exception', () => {
    // If this fails, the carve-out spread. That is a design decision, not a fix.
    expect([...ALLOWED_FS_IMPORTS]).toEqual(['lib/fs/node.ts']);
  });
});
