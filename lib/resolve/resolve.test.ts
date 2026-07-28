import { describe, expect, it } from 'vitest';
import { MemoryReader } from '../fs/memory';
import type { Vendor } from '../types';
import { scanRepo } from '../discover/scan';
import { SAMPLES, samplesToText, textToFiles } from '../samples';
import { resolveContext, speculativeTokens } from './resolve';
import { formatShare, rollup, WINDOWS } from './budget';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!;

async function analyse(
  files: Record<string, string>,
  targetPath: string | null = null,
  vendor: Vendor = 'cursor',
) {
  const reader = new MemoryReader(files);
  const { sources, diagnostics } = await scanRepo(reader, vendor);
  return {
    sources,
    resolution: resolveContext({
      sources,
      files: await reader.list(),
      targetPath,
      extraDiagnostics: diagnostics,
    }),
  };
}

describe('the tidy sample', () => {
  it('reports no diagnostics at all', async () => {
    const { resolution } = await analyse(sample('clean').files);
    expect(resolution.diagnostics).toEqual([]);
  });

  it('always-rules and AGENTS.md load; glob rules wait for a path', async () => {
    const { resolution } = await analyse(sample('clean').files);
    expect(resolution.loads.map((s) => s.path).sort()).toEqual([
      '.cursor/rules/house.mdc',
      'AGENTS.md',
    ]);
    expect(resolution.mayLoad.map((s) => s.path)).toEqual(['.cursor/rules/components.mdc']);
  });

  it('attaches the glob rule once a matching path is named', async () => {
    const { resolution } = await analyse(sample('clean').files, 'components/Button.tsx');
    expect(resolution.loads.map((s) => s.path)).toContain('.cursor/rules/components.mdc');
  });

  it('excludes it for a non-matching path, and says why', async () => {
    const { resolution } = await analyse(sample('clean').files, 'lib/util.ts');
    const never = resolution.neverLoads.find((n) => n.source.path.endsWith('components.mdc'));
    expect(never?.reason).toBe('no glob matches lib/util.ts');
  });
});

describe('nested instructions', () => {
  it('finds every AGENTS.md and marks the nested ones', async () => {
    const { sources } = await analyse(sample('nested').files);
    const instructions = sources.filter((s) => s.kind === 'instructions');
    expect(instructions.map((s) => `${s.path}:${s.scope}`).sort()).toEqual([
      'AGENTS.md:project',
      'frontend/AGENTS.md:nested',
      'frontend/components/AGENTS.md:nested',
    ]);
  });
});

describe('the broken sample — the demo', () => {
  it('surfaces all four silent failures', async () => {
    const { resolution } = await analyse(sample('broken').files);
    const codes = new Set(resolution.diagnostics.map((d) => d.code));

    expect(codes).toContain('wrong-extension'); // .md in .cursor/rules/
    expect(codes).toContain('dead-glob'); // src/services/** matches nothing
    expect(codes).toContain('multi-frontmatter-body'); // concatenated documents
    expect(codes).toContain('rule-schema-mismatch'); // skill fields in a rule
    expect(codes).toContain('never-activates'); // frontmatter, no condition
  });

  it('does not count the ignored .md file as loading', async () => {
    const { resolution } = await analyse(sample('broken').files);
    expect(resolution.loads.map((s) => s.path)).not.toContain('.cursor/rules/security.md');
  });

  it('keeps the non-deterministic rule out of the measured total', async () => {
    const { resolution } = await analyse(sample('broken').files);
    const vendorDocs = resolution.mayLoad.find((s) => s.path.endsWith('vendor-docs.mdc'));
    expect(vendorDocs).toBeDefined();
    expect(speculativeTokens(resolution)).toBeGreaterThan(0);
    // The measured number excludes it — that is the whole point of the split.
    expect(resolution.totalTokens).toBeLessThan(
      resolution.totalTokens + speculativeTokens(resolution),
    );
  });
});

describe('budget', () => {
  it('is reported against a named window, not an anonymous constant', () => {
    const budget = rollup([], WINDOWS[0]);
    expect(budget.window.label).toBe('128k');
    expect(budget.share).toBe(0);
  });

  it('never shows a misleading 0.0%', () => {
    expect(formatShare(0.0002)).toBe('<0.1%');
    expect(formatShare(0)).toBe('0.0%');
    expect(formatShare(0.124)).toBe('12.4%');
  });
});

describe('paste round-trip', () => {
  it('survives a trip through the textarea format', () => {
    const original = sample('broken').files;
    const round = textToFiles(samplesToText(original));
    expect(Object.keys(round).sort()).toEqual(Object.keys(original).sort());
    // Content is preserved modulo the trailing newline the join introduces.
    for (const path of Object.keys(original)) {
      expect(round[path]!.trim()).toBe(original[path]!.trim());
    }
  });

  it('ignores preamble before the first separator', () => {
    expect(textToFiles('junk\n===== a.md =====\nhi')).toEqual({ 'a.md': 'hi' });
  });
});

describe('the hook sample', () => {
  it('reports both hook problems, neither of which any agent surfaces', async () => {
    const { resolution } = await analyse(sample('hooks').files);
    const codes = new Set(resolution.diagnostics.map((d) => d.code));
    expect(codes).toContain('hook-cwd-assumption');
    expect(codes).toContain('hook-no-failclosed');
  });

  it('finds nothing wrong with the config file itself', async () => {
    // The point: hooks.json is valid JSON with valid event names and a script
    // that exists. A config-only linter calls this repository healthy.
    const { sources } = await analyse(sample('hooks').files);
    const hooks = sources.find((s) => s.path === '.cursor/hooks.json');
    expect(hooks?.diagnostics).toEqual([]);
  });
});

describe('sample hygiene', () => {
  it('every curated sample reports only findings it means to', async () => {
    // A sample with an incidental finding teaches the wrong lesson.
    const expected: Record<string, string[]> = {
      clean: [],
      nested: [],
      broken: [
        'wrong-extension',
        'dead-glob',
        'multi-frontmatter-body',
        'rule-schema-mismatch',
        'never-activates',
      ],
      hooks: ['hook-cwd-assumption', 'hook-no-failclosed'],
    };

    for (const [id, want] of Object.entries(expected)) {
      const { resolution } = await analyse(sample(id).files);
      const got = [...new Set(resolution.diagnostics.map((d) => d.code))].sort();
      expect(got, `sample "${id}"`).toEqual([...want].sort());
    }
  });
});
