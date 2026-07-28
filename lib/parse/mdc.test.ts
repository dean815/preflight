import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseMdc } from './mdc';
import { charDiv4 } from '../tokens';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '__fixtures__');

function load(name: string): string {
  return readFileSync(join(fixtures, name), 'utf8');
}

function hasCode(
  diagnostics: { code: string }[],
  code: string,
): boolean {
  return diagnostics.some((d) => d.code === code);
}

describe('parseMdc', () => {
  it('classifies alwaysApply: true as always', () => {
    const result = parseMdc('.cursor/rules/always.mdc', load('always.mdc'));

    expect(result.type).toBe('always');
    expect(result.path).toBe('.cursor/rules/always.mdc');
    expect(result.frontmatter).toEqual({ alwaysApply: true });
    expect(result.body.trim()).toContain('company copyright header');
    expect(result.globs).toBeUndefined();
    expect(result.description).toBeUndefined();
    expect(result.tokens).toBe(charDiv4.count(load('always.mdc')));
    expect(result.diagnostics).toEqual([]);
  });

  it('classifies alwaysApply: false + globs as auto-attached', () => {
    const result = parseMdc('.cursor/rules/glob.mdc', load('glob.mdc'));

    expect(result.type).toBe('auto-attached');
    expect(result.globs).toEqual(['src/components/**/*.tsx']);
    expect(result.description).toBeUndefined();
    expect(result.frontmatter).toMatchObject({
      alwaysApply: false,
      globs: 'src/components/**/*.tsx',
    });
    expect(result.diagnostics).toEqual([]);
  });

  it('splits comma-separated globs into multiple patterns', () => {
    const result = parseMdc('.cursor/rules/commas.mdc', load('commas.mdc'));

    expect(result.type).toBe('auto-attached');
    expect(result.globs).toEqual(['docs/**/*.md', 'docs/**/*.mdx']);
  });

  it('keeps brace-expansion commas inside a single glob', () => {
    const result = parseMdc('.cursor/rules/braces.mdc', load('braces.mdc'));

    expect(result.type).toBe('auto-attached');
    expect(result.globs).toEqual(['src/**/*.{ts,tsx}']);
    expect(result.diagnostics).toEqual([]);
  });

  it('splits list commas but not commas inside brace expansion', () => {
    const result = parseMdc(
      '.cursor/rules/braces-and-list.mdc',
      load('braces-and-list.mdc'),
    );

    expect(result.globs).toEqual(['src/**/*.{ts,tsx}', 'docs/**/*.md']);
    expect(result.diagnostics).toEqual([]);
  });

  it('emits dead-glob-suspect for unbalanced braces in a glob', () => {
    const contents = `---
globs: src/**/*.{ts, docs/**/*.md
alwaysApply: false
---
Unbalanced brace — split or authoring error.
`;
    const result = parseMdc('.cursor/rules/unbalanced.mdc', contents);

    expect(hasCode(result.diagnostics, 'dead-glob-suspect')).toBe(true);
  });

  it('keeps a single glob with no comma as one pattern', () => {
    const result = parseMdc(
      '.cursor/rules/single-glob.mdc',
      load('single-glob.mdc'),
    );

    expect(result.type).toBe('auto-attached');
    expect(result.globs).toEqual(['src/lib/**/*.ts']);
  });

  it('keeps YAML array globs as separate patterns', () => {
    const contents = `---
globs:
  - src/**/*.ts
  - test/**/*.ts
alwaysApply: false
---
Array form.
`;
    const result = parseMdc('.cursor/rules/array-globs.mdc', contents);

    expect(result.globs).toEqual(['src/**/*.ts', 'test/**/*.ts']);
  });

  it('parses project parser.mdc comma-separated globs', () => {
    const contents = readFileSync(
      join(process.cwd(), '.cursor/rules/parser.mdc'),
      'utf8',
    );
    const result = parseMdc('.cursor/rules/parser.mdc', contents);

    expect(result.globs).toEqual([
      'lib/parse/**/*.ts',
      'lib/resolve/**/*.ts',
    ]);
  });

  it('classifies alwaysApply: false + description (no globs) as agent-requested', () => {
    const result = parseMdc(
      '.cursor/rules/described.mdc',
      load('described.mdc'),
    );

    expect(result.type).toBe('agent-requested');
    expect(result.description).toBe(
      'Database migration patterns and reversibility',
    );
    expect(result.globs).toBeUndefined();
    expect(result.diagnostics).toEqual([]);
  });

  it('classifies neither globs nor description as manual', () => {
    const result = parseMdc('.cursor/rules/manual.mdc', load('manual.mdc'));

    expect(result.type).toBe('manual');
    expect(result.globs).toBeUndefined();
    expect(result.description).toBeUndefined();
    expect(result.frontmatter).toEqual({ alwaysApply: false });
    expect(result.diagnostics).toEqual([]);
  });

  it('classifies alwaysApply: true with globs as always and ignores globs', () => {
    const result = parseMdc('.cursor/rules/both.mdc', load('both.mdc'));

    expect(result.type).toBe('always');
    expect(result.globs).toBeUndefined();
    expect(result.description).toBeUndefined();
    expect(result.frontmatter).toMatchObject({
      alwaysApply: true,
      globs: 'src/services/**/*.ts',
      description: 'should be ignored',
    });
    expect(result.diagnostics).toEqual([]);
  });

  it('emits a diagnostic for malformed frontmatter and never throws', () => {
    expect(() =>
      parseMdc('.cursor/rules/malformed.mdc', load('malformed.mdc')),
    ).not.toThrow();

    const result = parseMdc(
      '.cursor/rules/malformed.mdc',
      load('malformed.mdc'),
    );

    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(hasCode(result.diagnostics, 'malformed-frontmatter')).toBe(true);
    expect(result.body).toContain('Unterminated flow sequence');
  });

  it('treats no-frontmatter body as manual with a diagnostic', () => {
    const result = parseMdc(
      '.cursor/rules/no-frontmatter.mdc',
      load('no-frontmatter.mdc'),
    );

    expect(result.type).toBe('manual');
    expect(result.frontmatter).toEqual({});
    expect(result.body.trim()).toBe(
      'Just a body, no frontmatter delimiters at all.',
    );
    expect(hasCode(result.diagnostics, 'missing-frontmatter')).toBe(true);
  });

  it('emits rule-schema-mismatch when frontmatter uses SKILL.md fields', () => {
    const contents = `---
name: fake-skill
paths:
  - src/**
disable-model-invocation: true
alwaysApply: false
---
Body that looks like a skill.
`;
    const result = parseMdc('.cursor/rules/skill-shaped.mdc', contents);

    expect(hasCode(result.diagnostics, 'rule-schema-mismatch')).toBe(true);
    const diag = result.diagnostics.find(
      (d) => d.code === 'rule-schema-mismatch',
    );
    expect(diag?.severity).toBe('warning');
  });

  it('emits multi-frontmatter-body when more than two --- fences', () => {
    const contents = `---
alwaysApply: true
---
First document body.
---
alwaysApply: false
globs: other/**/*.ts
---
Second concatenated document.
`;
    const result = parseMdc('.cursor/rules/concat.mdc', contents);

    expect(hasCode(result.diagnostics, 'multi-frontmatter-body')).toBe(true);
  });

  it('emits nondeterministic-heavyweight for agent-requested rules over 2000 tokens', () => {
    const heavyBody = 'x'.repeat(8004); // 8004/4 = 2001 tokens
    const contents = `---
description: "heavy agent-requested rule"
alwaysApply: false
---
${heavyBody}
`;
    const result = parseMdc('.cursor/rules/heavy.mdc', contents);

    expect(result.type).toBe('agent-requested');
    expect(result.tokens).toBeGreaterThan(2000);
    expect(hasCode(result.diagnostics, 'nondeterministic-heavyweight')).toBe(
      true,
    );
  });

  it('treats absent alwaysApply as false', () => {
    const contents = `---
globs: lib/**/*.ts
---
No alwaysApply key.
`;
    const result = parseMdc('.cursor/rules/absent.mdc', contents);

    expect(result.type).toBe('auto-attached');
    expect(result.globs).toEqual(['lib/**/*.ts']);
  });

  it('counts tokens via the swappable counter interface', () => {
    const contents = load('manual.mdc');
    const result = parseMdc('.cursor/rules/manual.mdc', contents, {
      counter: { count: () => 42 },
    });

    expect(result.tokens).toBe(42);
  });
});
