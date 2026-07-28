import { describe, expect, it } from 'vitest';
import { charDiv4, measure, type TokenCounter } from './tokens';

describe('charDiv4', () => {
  it('floors rather than rounds', () => {
    expect(charDiv4.count('abcdefg')).toBe(1);
    expect(charDiv4.count('')).toBe(0);
  });
});

describe('measure', () => {
  it('reports bytes, chars and tokens as three different numbers', () => {
    // The em dash is one character and three bytes. Conflating the two is the
    // bug this function exists to prevent: a real audit found a 30,293-byte
    // file that is 29,646 characters, giving 7,573 vs 7,411 tokens depending on
    // which you divide.
    const m = measure('a — b');
    expect(m.chars).toBe(5);
    expect(m.bytes).toBe(7);
    expect(m.tokens).toBe(1);
  });

  it('agrees on all three for pure ASCII', () => {
    const m = measure('abcd');
    expect(m.bytes).toBe(m.chars);
    expect(m.tokens).toBe(1);
  });

  it('accepts a swapped-in counter', () => {
    const wordCounter: TokenCounter = { count: (t) => t.split(/\s+/).filter(Boolean).length };
    expect(measure('one two three', wordCounter).tokens).toBe(3);
  });
});
