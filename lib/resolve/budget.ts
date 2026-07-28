import type { ConfigSource } from '../types';

/**
 * What the loaded context costs.
 *
 * A percentage of "the context window" is meaningless without saying which
 * window — the same config is 6% of one model and 0.7% of another. So the window
 * is an explicit, labelled choice rather than a constant buried in the code, and
 * the UI shows the label next to the number.
 */
export interface ContextWindow {
  label: string;
  tokens: number;
}

export const WINDOWS: readonly ContextWindow[] = [
  { label: '128k', tokens: 128_000 },
  { label: '200k', tokens: 200_000 },
  { label: '1M', tokens: 1_000_000 },
];

export const DEFAULT_WINDOW: ContextWindow = WINDOWS[1]!;

export interface Budget {
  bytes: number;
  chars: number;
  tokens: number;
  window: ContextWindow;
  /** 0–1. What fraction of the window is gone before the user types. */
  share: number;
}

export function rollup(
  sources: readonly ConfigSource[],
  window: ContextWindow = DEFAULT_WINDOW,
): Budget {
  let bytes = 0;
  let chars = 0;
  let tokens = 0;
  for (const source of sources) {
    bytes += source.bytes;
    chars += source.chars;
    tokens += source.tokens;
  }
  return {
    bytes,
    chars,
    tokens,
    window,
    share: window.tokens > 0 ? tokens / window.tokens : 0,
  };
}

/** `12.4%`, or `<0.1%` rather than a misleading `0.0%`. */
export function formatShare(share: number): string {
  const pct = share * 100;
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return `${pct.toFixed(1)}%`;
}
