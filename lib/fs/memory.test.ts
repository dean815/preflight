import { describe, expect, it } from 'vitest';
import { MemoryReader } from './memory';
import { dirOf, joinPath, normalizePath } from './reader';

describe('MemoryReader', () => {
  const reader = new MemoryReader({
    'AGENTS.md': '# root\n',
    './.cursor/rules/a.mdc': '---\nalwaysApply: true\n---\nbody\n',
    'lib/parse/AGENTS.md': '# nested\n',
  });

  it('lists every path, sorted, with ./ stripped', async () => {
    expect(await reader.list()).toEqual([
      '.cursor/rules/a.mdc',
      'AGENTS.md',
      'lib/parse/AGENTS.md',
    ]);
  });

  it('reads by either normalised or raw path', async () => {
    expect(await reader.read('AGENTS.md')).toBe('# root\n');
    expect(await reader.read('./AGENTS.md')).toBe('# root\n');
  });

  it('returns null for a missing file rather than throwing', async () => {
    expect(await reader.read('nope.md')).toBeNull();
    expect(await reader.stat('nope.md')).toBeNull();
  });

  it('reports size in bytes, not characters', async () => {
    const multibyte = new MemoryReader({ 'x.md': 'a — b' }); // em dash is 3 bytes
    expect((await multibyte.stat('x.md'))?.bytes).toBe(7);
    expect((await multibyte.read('x.md'))?.length).toBe(5);
  });
});

describe('path helpers', () => {
  it('normalises separators and leading ./', () => {
    expect(normalizePath('.\\a\\b.ts')).toBe('a/b.ts');
    expect(normalizePath('/a/b.ts')).toBe('a/b.ts');
  });

  it('finds the containing directory', () => {
    expect(dirOf('lib/parse/mdc.ts')).toBe('lib/parse');
    expect(dirOf('AGENTS.md')).toBe('');
  });

  it('joins and resolves .. without escaping into nonsense', () => {
    expect(joinPath('lib/parse', '../tokens.ts')).toBe('lib/tokens.ts');
    expect(joinPath('', 'AGENTS.md')).toBe('AGENTS.md');
    expect(joinPath('a', '.', 'b')).toBe('a/b');
  });
});
