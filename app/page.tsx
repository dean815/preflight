'use client';

import { useEffect, useMemo, useState } from 'react';

import { BudgetBars } from '@/components/BudgetBars';
import { ConfigInput } from '@/components/ConfigInput';
import { DiagnosticList } from '@/components/DiagnosticList';
import { ResolutionGroups } from '@/components/ResolutionGroups';
import { scanRepo } from '@/lib/discover/scan';
import { MemoryReader } from '@/lib/fs/memory';
import { DEFAULT_SAMPLE, samplesToText, textToFiles } from '@/lib/samples';
import { DEFAULT_WINDOW, type ContextWindow } from '@/lib/resolve/budget';
import { resolveContext, speculativeTokens } from '@/lib/resolve/resolve';
import { VENDORS } from '@/lib/vendors';
import type { Resolution, Vendor } from '@/lib/types';

/**
 * Everything runs in the browser against a MemoryReader, so there is no API
 * route and nothing is uploaded. The read-only claim in the README is
 * structurally true rather than a promise.
 */
export default function Home() {
  const [text, setText] = useState(() => samplesToText(DEFAULT_SAMPLE.files));
  const [targetPath, setTargetPath] = useState('');
  const [contextWindow, setContextWindow] = useState<ContextWindow>(DEFAULT_WINDOW);
  const [vendor, setVendor] = useState<Vendor>('cursor');
  const [resolution, setResolution] = useState<Resolution | null>(null);

  const files = useMemo(() => textToFiles(text), [text]);

  useEffect(() => {
    let cancelled = false;
    const reader = new MemoryReader(files);
    void (async () => {
      const { sources, diagnostics } = await scanRepo(reader, vendor);
      const next = resolveContext({
        sources,
        files: await reader.list(),
        targetPath: targetPath.trim() === '' ? null : targetPath.trim(),
        window: contextWindow,
        extraDiagnostics: diagnostics,
      });
      if (!cancelled) setResolution(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [files, targetPath, contextWindow, vendor]);

  const fileCount = Object.keys(files).length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8 border-b border-rule pb-6">
        <p className="font-mono text-[0.68rem] tracking-[0.14em] text-accent uppercase">
          Preflight
        </p>
        <h1 className="mt-2 font-mono text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
          See what your agent actually loads
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-ink-2">
          Agent configuration fails quietly. A <code className="font-mono">.md</code> in{' '}
          <code className="font-mono">.cursor/rules/</code> is ignored, a glob matching zero
          files never fires, and nothing tells you. Paste a repository below.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div>
          <ConfigInput
            text={text}
            onText={setText}
            targetPath={targetPath}
            onTargetPath={setTargetPath}
            window={contextWindow}
            onWindow={setContextWindow}
            vendor={vendor}
            onVendor={setVendor}
            fileCount={fileCount}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          {resolution === null ? (
            <p className="text-sm text-ink-3">Resolving…</p>
          ) : fileCount === 0 ? (
            <p className="rounded border border-rule bg-paper-2 p-4 text-sm text-ink-2">
              No files yet. Pick one of the samples to see what this does — the third one is
              the interesting one.
            </p>
          ) : (
            <>
              <BudgetBars
                sources={resolution.loads}
                totalTokens={resolution.totalTokens}
                speculativeTokens={speculativeTokens(resolution)}
                window={contextWindow}
              />
              <DiagnosticList diagnostics={resolution.diagnostics} />
              <ResolutionGroups resolution={resolution} />
            </>
          )}
        </div>
      </div>

      <footer className="mt-12 border-t border-rule pt-6 text-xs text-ink-3">
        <p>
          Reading as <span className="text-ink-2">{VENDORS[vendor].label}</span>. Instruction
          files and rules are parsed; hooks, MCP and skills are detected and reported, not
          parsed — see <code className="font-mono">docs/VENDORS.md</code>.
        </p>
        {VENDORS[vendor].notes.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {VENDORS[vendor].notes.map((note) => (
              <li key={note}>· {note}</li>
            ))}
          </ul>
        )}
      </footer>
    </main>
  );
}
