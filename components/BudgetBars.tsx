'use client';

import type { ConfigSource } from '@/lib/types';
import { type ContextWindow, formatShare } from '@/lib/resolve/budget';

interface Props {
  sources: readonly ConfigSource[];
  totalTokens: number;
  speculativeTokens: number;
  window: ContextWindow;
}

/**
 * Per-source cost, plus what it adds up to.
 *
 * Each row is two lines, always — name and count on one, a full-width bar on the
 * next. Trying to fit a label, a bar and a number on one line collapses the bar
 * to nothing under 640px, and 375px is an explicit acceptance criterion.
 */
export function BudgetBars({ sources, totalTokens, speculativeTokens, window }: Props) {
  const max = Math.max(1, ...sources.map((s) => s.tokens));

  return (
    <section aria-labelledby="budget-heading" className="rounded border border-rule bg-paper-2 p-4">
      <h2
        id="budget-heading"
        className="mb-3 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-ink-3"
      >
        Context budget
      </h2>

      {sources.length === 0 ? (
        <p className="text-sm text-ink-3">Nothing loads deterministically.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sources.map((source) => (
            <li key={source.id}>
              <div className="flex items-baseline justify-between gap-3 font-mono text-xs">
                <span className="truncate text-ink-2">{source.path}</span>
                <span className="tabular shrink-0 text-ink-3">
                  {source.tokens.toLocaleString()} tok
                </span>
              </div>
              <div
                className="mt-1 h-2 w-full overflow-hidden rounded bg-paper-3"
                role="img"
                aria-label={`${source.path}: ${source.tokens} tokens`}
              >
                <div
                  className="h-full rounded bg-accent"
                  style={{ width: `${Math.max(2, (source.tokens / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-rule pt-3 font-mono text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ink-2">Loaded before you type</span>
          <span className="tabular font-semibold text-ink">
            {totalTokens.toLocaleString()} tok · {formatShare(totalTokens / window.tokens)}
          </span>
        </div>
        <p className="mt-1 text-[0.68rem] text-ink-3">
          against a {window.label} window
          {speculativeTokens > 0 && (
            <>
              {' · '}
              <span className="text-warn">
                +{speculativeTokens.toLocaleString()} more may load
              </span>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
