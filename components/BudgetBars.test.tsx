import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BudgetBars } from './BudgetBars';
import { WINDOWS } from '@/lib/resolve/budget';
import type { ConfigSource } from '@/lib/types';

function source(path: string, tokens: number): ConfigSource {
  return {
    id: `cursor:${path}`,
    vendor: 'cursor',
    kind: 'rule',
    scope: 'project',
    path,
    anchorDir: '',
    bytes: tokens * 4,
    chars: tokens * 4,
    tokens,
    activation: { mode: 'always' },
    detail: { kind: 'rule', ruleType: 'always', body: '' },
    diagnostics: [],
  };
}

describe('BudgetBars', () => {
  it('names the window the percentage is measured against', () => {
    // A percentage with no window is meaningless — the same config is 6% of one
    // model and 0.7% of another.
    render(
      <BudgetBars
        sources={[source('AGENTS.md', 1000)]}
        totalTokens={1000}
        speculativeTokens={0}
        window={WINDOWS[0]!}
      />,
    );
    expect(screen.getByText(/against a 128k window/)).toBeInTheDocument();
  });

  it('shows speculative tokens separately, never folded into the total', () => {
    render(
      <BudgetBars
        sources={[source('AGENTS.md', 1000)]}
        totalTokens={1000}
        speculativeTokens={7411}
        window={WINDOWS[1]!}
      />,
    );
    // "1,000 tok" appears twice by design: once on the source's own row, once
    // as the total. Scoped to the span because the wrapping div matches too.
    expect(screen.getByText(/1,000 tok · /, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/\+7,411 more may load/)).toBeInTheDocument();
  });

  it('says so plainly when nothing loads deterministically', () => {
    render(
      <BudgetBars sources={[]} totalTokens={0} speculativeTokens={0} window={WINDOWS[1]!} />,
    );
    expect(screen.getByText(/Nothing loads deterministically/)).toBeInTheDocument();
  });
});
