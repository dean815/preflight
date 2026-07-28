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
