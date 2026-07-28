'use client';

import { CATALOG } from '@/lib/diagnostics';
import type { Diagnostic } from '@/lib/types';

const TONE: Record<Diagnostic['severity'], string> = {
  error: 'border-crit bg-crit-soft text-crit',
  warning: 'border-warn bg-warn-soft text-warn',
  info: 'border-accent bg-accent-soft text-accent',
};

/** Findings, worst first. Empty is a real state and says so. */
export function DiagnosticList({ diagnostics }: { diagnostics: readonly Diagnostic[] }) {
  const order: Diagnostic['severity'][] = ['error', 'warning', 'info'];
  const sorted = [...diagnostics].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );

  return (
    <section aria-labelledby="findings-heading">
      <h2
        id="findings-heading"
        className="mb-3 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-ink-3"
      >
        Findings {sorted.length > 0 && `(${sorted.length})`}
      </h2>

      {sorted.length === 0 ? (
        <p className="rounded border border-rule bg-paper-2 p-4 text-sm text-ink-2">
          Nothing silently broken. Every source either loads, may load, or says why it
          doesn&apos;t.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sorted.map((d, i) => (
            <li
              key={`${d.code}-${i}`}
              className={`rounded border-l-2 bg-paper-2 p-3 ${TONE[d.severity]} border-y-0 border-r-0`}
            >
              <p className="font-mono text-[0.68rem] uppercase tracking-[0.08em]">
                {CATALOG[d.code].title}
              </p>
              <p className="mt-1 text-sm text-ink">{d.message}</p>
              <p className="mt-1 text-xs text-ink-2">{CATALOG[d.code].why}</p>
              {d.fix && <p className="mt-1 text-xs text-ink-3">Fix: {d.fix}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
