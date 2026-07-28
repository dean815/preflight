/**
 * Swappable token-counting seam. v1 uses characters/4; swap the
 * implementation later without touching parsers.
 */
export interface TokenCounter {
  count(text: string): number;
}

/** Rough estimate: one token ≈ four characters. */
export const charDiv4: TokenCounter = {
  count(text: string): number {
    return Math.floor(text.length / 4);
  },
};

export interface Measurement {
  bytes: number;
  chars: number;
  tokens: number;
}

/**
 * Bytes, characters and tokens are three different numbers, and every vendor
 * limit is denominated in a different one: Codex truncates instructions at
 * 32 KiB of *bytes*, Antigravity caps a rule at 12,000 *characters*, and a
 * context window is counted in *tokens*.
 *
 * A file with multi-byte characters gives three different answers — so report
 * all three rather than picking one and hoping.
 */
export function measure(text: string, counter: TokenCounter = charDiv4): Measurement {
  return {
    bytes: new TextEncoder().encode(text).length,
    chars: text.length,
    tokens: counter.count(text),
  };
}
