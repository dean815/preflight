import { diag } from '../diagnostics';
import type { ConfigSource, Diagnostic, NeverLoads, Resolution } from '../types';
import { compileGlobs, countMatches, matchesPath } from './glob';
import { type ContextWindow, DEFAULT_WINDOW, rollup } from './budget';

/**
 * Sort every source into what actually loads, what might, and what never will.
 *
 * The three-way split is the product's whole opinion. Merging "loads" and "may
 * load" would report a context budget that is not real: an agent-requested rule
 * loads only if the model decides the description is relevant, so counting its
 * tokens as spent is a guess dressed as a measurement.
 */

export interface ResolveInput {
  sources: readonly ConfigSource[];
  /** Every path in the repository — needed for dead-glob detection. */
  files: readonly string[];
  /** Simulate "the agent is editing this file", or null for the repo-wide view. */
  targetPath?: string | null;
  window?: ContextWindow;
  /** Repository-level findings from the scan — not attached to any one source. */
  extraDiagnostics?: readonly Diagnostic[];
}

export function resolveContext(input: ResolveInput): Resolution {
  const { sources, files } = input;
  const targetPath = input.targetPath ?? null;
  const window = input.window ?? DEFAULT_WINDOW;

  const loads: ConfigSource[] = [];
  const mayLoad: ConfigSource[] = [];
  const neverLoads: NeverLoads[] = [];
  const diagnostics: Diagnostic[] = [];

  for (const source of sources) {
    const { activation } = source;

    switch (activation.mode) {
      case 'always':
        loads.push(source);
        break;

      case 'glob': {
        const matchers = compileGlobs(activation.globs);
        const dead = matchers.filter((m) => countMatches(m, files) === 0);

        // A pattern matching zero files can never attach, and nothing warns you.
        if (dead.length > 0) {
          diagnostics.push(
            diag(
              'dead-glob',
              `${source.path}: ${dead.length === matchers.length ? 'no pattern' : 'pattern'} ${dead
                .map((m) => JSON.stringify(m.pattern))
                .join(', ')} matches any file in this repository.`,
              'Fix the pattern, or delete the rule.',
            ),
          );
        }

        if (dead.length === matchers.length) {
          neverLoads.push({ source, reason: 'every glob matches zero files' });
        } else if (targetPath === null) {
          // Repo-wide view: it attaches for some files, just not a specific one.
          mayLoad.push(source);
        } else if (matchesPath(matchers, targetPath)) {
          loads.push(source);
        } else {
          neverLoads.push({ source, reason: `no glob matches ${targetPath}` });
        }
        break;
      }

      case 'model-decided':
        // Non-deterministic by design. Never summed into the total.
        mayLoad.push(source);
        break;

      case 'manual':
        neverLoads.push({
          source,
          reason: `only loads when invoked explicitly (${activation.invocation})`,
        });
        break;
    }
  }

  const budget = rollup(loads, window);

  return {
    targetPath,
    loads,
    mayLoad,
    neverLoads,
    totalTokens: budget.tokens,
    windowTokens: window.tokens,
    windowShare: budget.share,
    diagnostics: [
      ...(input.extraDiagnostics ?? []),
      ...diagnostics,
      ...sources.flatMap((s) => s.diagnostics),
    ],
  };
}

/**
 * Tokens that *might* also arrive. Reported separately so a reader can see the
 * worst case without it contaminating the measured number.
 */
export function speculativeTokens(resolution: Resolution): number {
  return resolution.mayLoad.reduce((sum, s) => sum + s.tokens, 0);
}
