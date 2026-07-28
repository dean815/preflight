import { describe, expect, it } from 'vitest';
import { compileGlob, compileGlobs, countMatches, deadGlobs, matchesPath } from './glob';

const REPO = [
  'AGENTS.md',
  'README.md',
  'app/page.tsx',
  'app/layout.tsx',
  'lib/tokens.ts',
  'lib/parse/mdc.ts',
  'lib/parse/mdc.test.ts',
  'lib/parse/__fixtures__/always.mdc',
  '.cursor/rules/parser.mdc',
  '.cursor/hooks.json',
  'components/BudgetBars.tsx',
];

const matches = (pattern: string) =>
  REPO.filter((f) => compileGlob(pattern).test(f));

describe('glob semantics', () => {
  it('** spans zero or more directories', () => {
    // The classic off-by-one: lib/tokens.ts must match, not just nested files.
    expect(matches('lib/**/*.ts')).toEqual([
      'lib/tokens.ts',
      'lib/parse/mdc.ts',
      'lib/parse/mdc.test.ts',
    ]);
  });

  it('* does not cross a directory boundary', () => {
    expect(matches('*.md')).toEqual(['AGENTS.md', 'README.md']);
    expect(matches('lib/*.ts')).toEqual(['lib/tokens.ts']);
  });

  it('matches dotfile directories — the whole point of this tool', () => {
    // Without dot:true every .cursor/ and .claude/ path silently misses.
    expect(matches('.cursor/**/*.mdc')).toEqual(['.cursor/rules/parser.mdc']);
    expect(matches('.cursor/**')).toContain('.cursor/hooks.json');
  });

  it('expands braces', () => {
    expect(matches('app/**/*.{ts,tsx}')).toEqual(['app/page.tsx', 'app/layout.tsx']);
  });

  it('normalises a leading ./ and backslashes', () => {
    expect(compileGlob('./lib/**/*.ts').test('lib/tokens.ts')).toBe(true);
    expect(compileGlob('lib/**/*.ts').test('.\\lib\\tokens.ts')).toBe(true);
  });

  it('treats an unparseable or empty pattern as matching nothing', () => {
    expect(compileGlob('').test('anything')).toBe(false);
    expect(compileGlob('   ').test('anything')).toBe(false);
  });

  it('does not throw on a pathological pattern', () => {
    expect(() => compileGlob('[').test('a.ts')).not.toThrow();
    expect(() => compileGlob('{unclosed').test('a.ts')).not.toThrow();
  });
});

describe('matchesPath', () => {
  it('is true when any pattern matches', () => {
    const m = compileGlobs(['docs/**/*.md', 'lib/**/*.ts']);
    expect(matchesPath(m, 'lib/parse/mdc.ts')).toBe(true);
    expect(matchesPath(m, 'app/page.tsx')).toBe(false);
  });

  it('is false for an empty pattern list', () => {
    expect(matchesPath([], 'lib/tokens.ts')).toBe(false);
  });
});

describe('dead glob detection', () => {
  it('counts matches across the repository', () => {
    expect(countMatches(compileGlob('lib/**/*.ts'), REPO)).toBe(3);
    expect(countMatches(compileGlob('src/**/*.ts'), REPO)).toBe(0);
  });

  it('reports patterns that match nothing', () => {
    // src/services/** is the canonical dead glob: valid syntax, zero files,
    // no warning from any agent.
    const m = compileGlobs(['lib/**/*.ts', 'src/services/**/*.ts']);
    expect(deadGlobs(m, REPO)).toEqual(['src/services/**/*.ts']);
  });

  it('treats a broken brace split as dead', () => {
    // What a naive comma split produces from src/**/*.{ts,tsx}.
    expect(deadGlobs(compileGlobs(['app/**/*.{ts', 'tsx}']), REPO)).toEqual([
      'app/**/*.{ts',
      'tsx}',
    ]);
  });
});
