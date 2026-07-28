import { describe, expect, it } from 'vitest';
import { MemoryReader } from '../fs/memory';
import { scanRepo } from '../discover/scan';
import type { Vendor } from '../types';
import { findImports, resolveImports } from '../parse/imports';

const scan = (files: Record<string, string>, vendor: Vendor) =>
  scanRepo(new MemoryReader(files), vendor);

const codes = (r: { diagnostics: { code: string }[] }) => r.diagnostics.map((d) => d.code);
const paths = (r: { sources: { path: string }[] }) => r.sources.map((s) => s.path);

describe('Claude Code does not read AGENTS.md', () => {
  const agentsOnly = {
    'AGENTS.md': '# Conventions\n\nUse named exports.\n',
    'src/index.ts': 'export const x = 1;\n',
  };

  it('loads AGENTS.md for Cursor', async () => {
    const result = await scan(agentsOnly, 'cursor');
    expect(paths(result)).toContain('AGENTS.md');
    expect(codes(result)).not.toContain('agents-md-not-read-by-vendor');
  });

  it('loads nothing for Claude Code, and says so', async () => {
    // The headline cross-vendor finding: a repo that standardised on AGENTS.md
    // hands Claude Code an empty context, with no error anywhere.
    const result = await scan(agentsOnly, 'claude-code');
    expect(paths(result)).not.toContain('AGENTS.md');
    expect(codes(result)).toContain('agents-md-not-read-by-vendor');
  });

  it('stays quiet when a CLAUDE.md bridges to it', async () => {
    // The documented workaround. If it is already in place there is nothing to
    // report, and reporting anyway would be noise.
    const result = await scan(
      { ...agentsOnly, 'CLAUDE.md': 'Project notes.\n\n@AGENTS.md\n' },
      'claude-code',
    );
    expect(codes(result)).not.toContain('agents-md-not-read-by-vendor');
    expect(paths(result)).toContain('CLAUDE.md');
  });

  it('still fires when the @AGENTS.md sits inside a code fence', async () => {
    const result = await scan(
      { ...agentsOnly, 'CLAUDE.md': 'Example:\n\n```\n@AGENTS.md\n```\n' },
      'claude-code',
    );
    expect(codes(result)).toContain('agents-md-not-read-by-vendor');
  });
});

describe('Codex instruction resolution', () => {
  it('takes AGENTS.override.md over AGENTS.md in the same directory', async () => {
    const result = await scan(
      {
        'AGENTS.md': 'base\n',
        'AGENTS.override.md': 'override\n',
        'src/a.ts': '',
      },
      'codex',
    );
    expect(paths(result)).toEqual(['AGENTS.override.md']);
  });

  it('reads both AGENTS.md files when they are in different directories', async () => {
    const result = await scan(
      { 'AGENTS.md': 'root\n', 'src/AGENTS.md': 'nested\n', 'src/a.ts': '' },
      'codex',
    );
    expect(paths(result).sort()).toEqual(['AGENTS.md', 'src/AGENTS.md']);
  });

  it('reports the 32 KiB budget being exhausted', async () => {
    // The budget finding belongs to the file it truncates, so it lands on the
    // source rather than in the repository-level list.
    const big = 'x'.repeat(30 * 1024);
    const result = await scan(
      { 'AGENTS.md': big, 'a/AGENTS.md': big, 'b/AGENTS.md': big },
      'codex',
    );
    const perSource = result.sources.flatMap((s) => s.diagnostics.map((d) => d.code));
    expect(perSource.filter((c) => c === 'byte-budget-exceeded').length).toBe(2);

    // The first file fits entirely; the second is cut mid-way; the third never
    // starts. All three are silent in the agent itself.
    const second = result.sources.find((s) => s.path === 'a/AGENTS.md');
    expect(second?.detail).toMatchObject({ truncatedAtBytes: 2048 });
  });

  it('does not apply that budget to other vendors', async () => {
    const big = 'x'.repeat(40 * 1024);
    const result = await scan({ 'AGENTS.md': big }, 'cursor');
    expect(codes(result)).not.toContain('byte-budget-exceeded');
  });
});

describe('Antigravity', () => {
  it('reports that GEMINI.md vs AGENTS.md precedence is undocumented', async () => {
    // Third-party blogs claim GEMINI.md wins. Google does not say so anywhere,
    // and a tool caught guessing is worse than one that admits a gap.
    const result = await scan({ 'GEMINI.md': 'a\n', 'AGENTS.md': 'b\n' }, 'antigravity');
    expect(codes(result)).toContain('precedence-unknown');
  });

  it('stays quiet when only one of them is present', async () => {
    const result = await scan({ 'GEMINI.md': 'a\n' }, 'antigravity');
    expect(codes(result)).not.toContain('precedence-unknown');
  });

  it('flags a rule past the 12,000 character cap', async () => {
    const result = await scan(
      { '.agents/rules/big.md': 'y'.repeat(13_000), 'src/a.ts': '' },
      'antigravity',
    );
    const rule = result.sources.find((s) => s.path === '.agents/rules/big.md');
    expect(rule?.diagnostics.map((d) => d.code)).toContain('byte-budget-exceeded');
  });
});

describe('Cursor rule directory', () => {
  it('ignores a .md file sitting in .cursor/rules/', async () => {
    const result = await scan(
      { '.cursor/rules/a.md': '---\nalwaysApply: true\n---\nhi\n' },
      'cursor',
    );
    const source = result.sources.find((s) => s.path === '.cursor/rules/a.md');
    expect(source?.diagnostics.map((d) => d.code)).toContain('wrong-extension');
  });

  it('does not apply the Cursor rules directory to Claude Code', async () => {
    const result = await scan({ '.cursor/rules/a.mdc': '---\nalwaysApply: true\n---\n' }, 'claude-code');
    expect(paths(result)).not.toContain('.cursor/rules/a.mdc');
  });
});

describe('Claude Code rules use a paths: dialect, not Cursor frontmatter', () => {
  it('treats paths: as a glob activation', async () => {
    const result = await scan(
      { '.claude/rules/api.md': '---\npaths:\n  - src/api/**/*.ts\n---\nRules.\n', 'src/api/a.ts': '' },
      'claude-code',
    );
    const rule = result.sources.find((s) => s.path === '.claude/rules/api.md');
    expect(rule?.activation).toEqual({ mode: 'glob', globs: ['src/api/**/*.ts'] });
  });

  it('loads a rule with no paths: at startup', async () => {
    const result = await scan({ '.claude/rules/all.md': 'Always relevant.\n' }, 'claude-code');
    const rule = result.sources.find((s) => s.path === '.claude/rules/all.md');
    expect(rule?.activation).toEqual({ mode: 'always' });
  });
});

describe('@path imports', () => {
  it('skips code spans and fenced blocks', () => {
    expect(findImports('see @docs/a.md and `@notthis` too')).toEqual(['docs/a.md']);
    expect(findImports('```\n@fenced.md\n```\n@real.md')).toEqual(['real.md']);
  });

  it('resolves relative to the containing file, not the repo root', () => {
    // The interesting failure: anchoring at the root makes a nested CLAUDE.md
    // full of imports resolve to nothing, silently.
    const refs = resolveImports({
      fromPath: 'packages/api/CLAUDE.md',
      contents: '@shared/style.md',
      files: ['packages/api/shared/style.md'],
    });
    expect(refs[0]?.resolved).toBe('packages/api/shared/style.md');
  });

  it('marks a missing target unresolved rather than guessing', () => {
    const refs = resolveImports({
      fromPath: 'CLAUDE.md',
      contents: '@nope.md',
      files: ['CLAUDE.md'],
    });
    expect(refs[0]?.resolved).toBeNull();
  });

  it('marks paths outside the workspace as external', () => {
    const refs = resolveImports({
      fromPath: 'CLAUDE.md',
      contents: '@~/.claude/global.md',
      files: [],
    });
    expect(refs[0]?.external).toBe(true);
  });
});
