'use client';

import type { ConfigSource, NeverLoads, Resolution } from '@/lib/types';

/**
 * The three-way split — Loads / May load / Never loads — rendered twice.
 *
 * A table at `sm` and up, cards below. Not one responsive table with
 * `overflow-x-auto`: that satisfies "the page doesn't scroll sideways" while
 * still looking broken in a 375px screenshot, and the screenshot is the actual
 * acceptance criterion.
 */

function activationLabel(source: ConfigSource): string {
  switch (source.activation.mode) {
    case 'always':
      return 'always';
    case 'glob':
      return source.activation.globs.join(', ') || '(no pattern)';
    case 'model-decided':
      return 'model decides';
    case 'manual':
      return source.activation.invocation;
  }
}

interface Row {
  source: ConfigSource;
  note: string;
}

function Group({
  title,
  hint,
  rows,
  tone,
  countTokens,
}: {
  title: string;
  hint: string;
  rows: Row[];
  tone: string;
  countTokens: boolean;
}) {
  const total = rows.reduce((sum, r) => sum + r.source.tokens, 0);

  return (
    <section className="mb-6" aria-labelledby={`group-${title.replace(/\s+/g, '-')}`}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id={`group-${title.replace(/\s+/g, '-')}`}
          className={`font-mono text-[0.72rem] uppercase tracking-[0.1em] ${tone}`}
        >
          {title} ({rows.length})
        </h3>
        <p className="tabular font-mono text-[0.68rem] text-ink-3">
          {countTokens
            ? `${total.toLocaleString()} tok`
            : `${total.toLocaleString()} tok — not counted`}
        </p>
      </div>
      <p className="mb-2 text-xs text-ink-3">{hint}</p>

      {rows.length === 0 ? (
        <p className="rounded border border-rule bg-paper-2 p-3 text-sm text-ink-3">None.</p>
      ) : (
        <>
          {/* Table — sm and up */}
          <div className="hidden overflow-hidden rounded border border-rule sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-paper-3">
                  {['Source', 'Kind', 'Activates on', 'Tokens'].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-3 py-2 text-left font-mono text-[0.62rem] font-medium uppercase tracking-[0.1em] text-ink-3"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ source, note }) => (
                  <tr key={source.id} className="border-t border-rule bg-paper-2">
                    <td className="px-3 py-2 align-top font-mono text-xs text-ink">
                      {source.path}
                      {note && <span className="block text-[0.68rem] text-ink-3">{note}</span>}
                    </td>
                    <td className="px-3 py-2 align-top font-mono text-xs text-ink-2">
                      {source.kind}
                    </td>
                    <td className="px-3 py-2 align-top font-mono text-xs break-all text-ink-2">
                      {activationLabel(source)}
                    </td>
                    <td className="tabular px-3 py-2 text-right align-top font-mono text-xs text-ink-2">
                      {source.tokens.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — below sm */}
          <ul className="flex flex-col gap-2 sm:hidden">
            {rows.map(({ source, note }) => (
              <li key={source.id} className="rounded border border-rule bg-paper-2 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="break-all font-mono text-xs text-ink">{source.path}</span>
                  <span className="tabular shrink-0 font-mono text-[0.68rem] text-ink-3">
                    {source.tokens.toLocaleString()} tok
                  </span>
                </div>
                <p className="mt-1 break-all font-mono text-[0.68rem] text-ink-2">
                  {source.kind} · {activationLabel(source)}
                </p>
                {note && <p className="mt-1 text-[0.68rem] text-ink-3">{note}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function ResolutionGroups({ resolution }: { resolution: Resolution }) {
  const never: Row[] = resolution.neverLoads.map((n: NeverLoads) => ({
    source: n.source,
    note: n.reason,
  }));

  return (
    <div>
      <Group
        title="Loads"
        hint="Deterministic. This is what the agent sees before you type anything."
        tone="text-ok"
        countTokens
        rows={resolution.loads.map((source) => ({ source, note: '' }))}
      />
      <Group
        title="May load"
        hint="The model decides from the description, or it depends which file you touch. Never counted in the total — a guess is not a measurement."
        tone="text-warn"
        countTokens={false}
        rows={resolution.mayLoad.map((source) => ({ source, note: '' }))}
      />
      <Group
        title="Never loads"
        hint="Present in the repository and inert. Each row says why."
        tone="text-ink-3"
        countTokens={false}
        rows={never}
      />
    </div>
  );
}
