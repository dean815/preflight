import type { HookEntry } from '../types';

/**
 * Hook configuration, parsed shallowly.
 *
 * Enough to know which events are wired, what command each runs, and whether it
 * fails closed. Not enough to reason about handler semantics — that is out of
 * scope for v1 and the `SourceDetail` union says so.
 *
 * Event names are kept vendor-namespaced rather than normalised. Cursor uses
 * camelCase (`preToolUse`), the other three use PascalCase (`PreToolUse`), and
 * Antigravity's `PostInvocation` has no clean Claude Code equivalent. A lossy
 * normalisation would produce confidently wrong reports.
 */

export interface ParsedHooks {
  entries: HookEntry[];
  /** True when the file did not parse — reported, never thrown. */
  malformed: boolean;
}

const EMPTY: ParsedHooks = { entries: [], malformed: false };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Cursor / Antigravity shape:
 *   { version: 1, hooks: { <event>: [ { command, matcher, failClosed } ] } }
 *
 * Claude Code shape (settings.json):
 *   { hooks: { <Event>: [ { matcher, hooks: [ { type, command } ] } ] } }
 *
 * Both are handled here because the difference is one level of nesting, and
 * splitting them into two parsers would duplicate the traversal.
 */
export function parseHooks(contents: string): ParsedHooks {
  let root: unknown;
  try {
    root = JSON.parse(contents);
  } catch {
    return { entries: [], malformed: true };
  }

  const obj = asRecord(root);
  if (!obj) return EMPTY;

  const hooks = asRecord(obj.hooks);
  if (!hooks) return EMPTY;

  const entries: HookEntry[] = [];

  for (const [event, value] of Object.entries(hooks)) {
    if (!Array.isArray(value)) continue;

    for (const item of value) {
      const entry = asRecord(item);
      if (!entry) continue;

      const matcher = typeof entry.matcher === 'string' ? entry.matcher : undefined;

      // Claude Code nests the actual handlers one level deeper.
      const nested = Array.isArray(entry.hooks) ? entry.hooks : null;
      if (nested) {
        for (const handler of nested) {
          const h = asRecord(handler);
          if (!h) continue;
          entries.push({
            event,
            ...(typeof h.command === 'string' ? { command: h.command } : {}),
            ...(matcher !== undefined ? { matcher } : {}),
            ...(typeof h.type === 'string' ? { handlerType: h.type } : {}),
          });
        }
        continue;
      }

      entries.push({
        event,
        ...(typeof entry.command === 'string' ? { command: entry.command } : {}),
        ...(matcher !== undefined ? { matcher } : {}),
        ...(typeof entry.failClosed === 'boolean' ? { failClosed: entry.failClosed } : {}),
        ...(typeof entry.type === 'string' ? { handlerType: entry.type } : {}),
      });
    }
  }

  return { entries, malformed: false };
}

/**
 * Pull the script path out of a hook command.
 *
 * Commands are frequently `"/abs/path/to/node" "/abs/path/to/hook.js"` — a
 * quoted interpreter followed by a quoted script. Take the last token that looks
 * like a script, and ignore anything absolute since we can only see inside the
 * repository.
 */
export function scriptPathFrom(command: string): string | null {
  const tokens = command.match(/"[^"]+"|'[^']+'|\S+/g) ?? [];
  const cleaned = tokens.map((t) => t.replace(/^["']|["']$/g, ''));

  for (let i = cleaned.length - 1; i >= 0; i--) {
    const token = cleaned[i]!;
    if (/\.(js|mjs|cjs|ts|sh|bash|py)$/.test(token)) {
      return token.startsWith('/') || token.startsWith('~') ? null : token.replace(/^\.\//, '');
    }
  }
  return null;
}

/** Hook events where a failure should block rather than let the action through. */
export const SECURITY_EVENTS = new Set([
  'beforeShellExecution',
  'beforeMCPExecution',
  'beforeReadFile',
  'preToolUse',
  'PreToolUse',
  'PermissionRequest',
]);
