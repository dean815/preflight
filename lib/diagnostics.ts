/**
 * Every finding Preflight can report, in one place.
 *
 * The union is closed so that adding a rule means adding a catalog entry — a
 * diagnostic with no title and no fix is worse than no diagnostic, because the
 * reader has to go and find out what it means.
 */

import type { Diagnostic } from './types';

export type DiagnosticCode =
  // ── Cursor .mdc parsing (implemented) ──────────────────────────────────────
  | 'missing-frontmatter'
  | 'malformed-frontmatter'
  | 'multi-frontmatter-body'
  | 'rule-schema-mismatch'
  | 'nondeterministic-heavyweight'
  | 'dead-glob-suspect'
  // ── Cross-vendor ───────────────────────────────────────────────────────────
  | 'agents-md-not-read-by-vendor'
  | 'wrong-extension'
  | 'dead-glob'
  | 'never-activates'
  | 'byte-budget-exceeded'
  | 'precedence-unknown'
  | 'format-not-parsed'
  // ── Imports ────────────────────────────────────────────────────────────────
  | 'import-unresolved'
  | 'import-depth-exceeded'
  | 'import-external-approval-gated'
  // ── Hooks and MCP ──────────────────────────────────────────────────────────
  | 'hook-cwd-assumption'
  | 'hook-no-failclosed'
  | 'hook-script-missing'
  | 'mcp-surface-gap'
  // ── Skills and subagents ───────────────────────────────────────────────────
  | 'skill-name-folder-mismatch'
  | 'duplicate-name-nondeterministic';

interface CatalogEntry {
  severity: Diagnostic['severity'];
  title: string;
  /** Why it matters, in one line. Shown under the title in the UI. */
  why: string;
}

export const CATALOG: Record<DiagnosticCode, CatalogEntry> = {
  'missing-frontmatter': {
    severity: 'warning',
    title: 'No frontmatter',
    why: 'Without frontmatter a rule is manual-only — it never attaches on its own.',
  },
  'malformed-frontmatter': {
    severity: 'error',
    title: 'Malformed frontmatter',
    why: 'The rule is dropped entirely, with no error shown to you.',
  },
  'multi-frontmatter-body': {
    severity: 'warning',
    title: 'Concatenated documents',
    why: 'Only the first block parses. The rest arrives as prose the model reads as content.',
  },
  'rule-schema-mismatch': {
    severity: 'warning',
    title: 'Skill fields in a rule',
    why: 'Fields like `name` belong to SKILL.md. This is usually a misfiled skill.',
  },
  'nondeterministic-heavyweight': {
    severity: 'warning',
    title: 'Large, and loads by judgement',
    why: 'A big payload that may or may not appear is not something to build on.',
  },
  'dead-glob-suspect': {
    severity: 'warning',
    title: 'Suspicious glob syntax',
    why: 'Unbalanced braces — likely a comma split that broke a {a,b} expansion.',
  },
  'agents-md-not-read-by-vendor': {
    severity: 'error',
    title: 'AGENTS.md is not read by this agent',
    why: 'Claude Code reads CLAUDE.md. A repo with only AGENTS.md gives it nothing.',
  },
  'wrong-extension': {
    severity: 'error',
    title: 'Wrong extension for this directory',
    why: 'A .md file in .cursor/rules/ is ignored outright, with no warning.',
  },
  'dead-glob': {
    severity: 'warning',
    title: 'Glob matches no files',
    why: 'The rule can never attach in this repository.',
  },
  'never-activates': {
    severity: 'warning',
    title: 'No activation condition',
    why: 'No alwaysApply, no globs, no description — it can only load if named explicitly.',
  },
  'byte-budget-exceeded': {
    severity: 'error',
    title: 'Past the vendor size limit',
    why: 'Content beyond the cap is silently dropped. Codex truncates at 32 KiB; Antigravity caps rules at 12,000 characters.',
  },
  'precedence-unknown': {
    severity: 'info',
    title: 'Precedence is undocumented',
    why: 'Two sources conflict and the vendor does not publish which wins. Reported rather than guessed.',
  },
  'format-not-parsed': {
    severity: 'info',
    title: 'Detected, not parsed',
    why: 'This file is recognised but its contents are out of scope for v1.',
  },
  'import-unresolved': {
    severity: 'error',
    title: 'Import target missing',
    why: 'The referenced file does not exist, so the import contributes nothing.',
  },
  'import-depth-exceeded': {
    severity: 'warning',
    title: 'Import chain too deep',
    why: 'Claude Code stops following imports after 4 hops.',
  },
  'import-external-approval-gated': {
    severity: 'warning',
    title: 'Import points outside the workspace',
    why: 'Requires a one-time approval; declined once, it is disabled permanently and silently.',
  },
  'hook-cwd-assumption': {
    severity: 'error',
    title: 'Hook resolves paths from process.cwd()',
    why: 'User hooks run from the config directory, not the workspace, so the path is wrong — and the hook still exits 0.',
  },
  'hook-no-failclosed': {
    severity: 'warning',
    title: 'Security hook is fail-open',
    why: 'If the hook errors, the action proceeds. Needs failClosed: true.',
  },
  'hook-script-missing': {
    severity: 'error',
    title: 'Hook script not found',
    why: 'The command referenced by hooks config does not exist on disk.',
  },
  'mcp-surface-gap': {
    severity: 'warning',
    title: 'MCP servers configured for one agent only',
    why: 'Workflows depending on those tools lose them silently after a switch.',
  },
  'skill-name-folder-mismatch': {
    severity: 'error',
    title: 'Skill name does not match its folder',
    why: 'Cursor requires the frontmatter name to equal the parent directory name.',
  },
  'duplicate-name-nondeterministic': {
    severity: 'warning',
    title: 'Duplicate name',
    why: 'Two definitions share a name; which one wins depends on filesystem read order.',
  },
};

/** Build a diagnostic, taking severity from the catalog so it stays consistent. */
export function diag(
  code: DiagnosticCode,
  message: string,
  fix?: string,
): Diagnostic {
  return { severity: CATALOG[code].severity, code, message, ...(fix ? { fix } : {}) };
}
