/**
 * The shared model. Every parser produces `ConfigSource`; every consumer reads it.
 *
 * Three axes are kept separate on purpose, because conflating them is what makes
 * a multi-vendor tool collapse into a pile of special cases:
 *
 *   vendor  — who reads this file
 *   kind    — what role it plays
 *   scope   — where it sits in the hierarchy
 *
 * Policy that is a pure function of those three (load timing, how files combine,
 * precedence order) lives on the VendorProfile, not here. Putting it on the
 * source would mean every parser has to know vendor policy.
 */

import type { DiagnosticCode } from './diagnostics';

export type Vendor = 'cursor' | 'claude-code' | 'codex' | 'antigravity';

export type SourceKind =
  | 'instructions' // AGENTS.md, CLAUDE.md, GEMINI.md, AGENTS.override.md
  | 'rule' // .cursor/rules/*.mdc, .claude/rules/*.md, .agents/rules/*
  | 'skill' // SKILL.md — universal across all four
  | 'subagent'
  | 'command'
  | 'hooks'
  | 'mcp'
  | 'settings';

/**
 * Only scopes observable from a repository scan or a paste. Enterprise, system
 * and bundled config exist but cannot be seen from here, and shipping enum
 * members that are never populated is dead code.
 */
export type Scope = 'user' | 'project' | 'nested' | 'local' | 'unknown';

/** When the agent pulls this in. "Present in the repo" and "loaded" differ. */
export type LoadTiming = 'startup' | 'on-demand' | 'manual';

/** How multiple sources of the same kind combine. Varies by vendor. */
export type Combine =
  | 'concat'
  | 'override'
  | 'merge-deep'
  | 'first-wins'
  | 'none-both-visible';

/** Why a source would load. Four modes cover all four vendors. */
export type Activation =
  | { mode: 'always' }
  | { mode: 'glob'; globs: string[] }
  | { mode: 'model-decided'; description: string }
  | { mode: 'manual'; invocation: string };

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: DiagnosticCode;
  message: string;
  fix?: string;
}

/** Cursor's four rule types, derived from `.mdc` frontmatter. */
export type RuleType = 'always' | 'auto-attached' | 'agent-requested' | 'manual';

export interface ImportRef {
  /** The literal text, e.g. `@docs/SPEC.md`. */
  raw: string;
  /** Repo-relative, or null when it could not be resolved. */
  resolved: string | null;
  depth: number;
  /** Resolves outside the workspace — approval-gated, so it may never load. */
  external: boolean;
}

export interface HookEntry {
  event: string; // vendor-namespaced, deliberately NOT normalised
  command?: string;
  matcher?: string;
  failClosed?: boolean;
  handlerType?: string; // Claude Code: command | http | mcp_tool | prompt | agent
}

export interface McpServerRef {
  id: string;
  transport: 'stdio' | 'http' | 'unknown';
}

/**
 * The depth contract, expressed in the type system rather than in a doc.
 *
 * `instructions` and `rule` carry parsed content. Everything else carries just
 * enough to report that it exists and roughly what is in it. If someone wants to
 * deepen a shallow kind later, the compiler will show them every call site.
 */
export type SourceDetail =
  | {
      kind: 'instructions';
      body: string;
      imports: ImportRef[];
      /** Set when the vendor truncates — Codex at 32 KiB, Antigravity at 12k chars. */
      truncatedAtBytes?: number;
    }
  | {
      kind: 'rule';
      ruleType: RuleType;
      globs?: string[];
      description?: string;
      body: string;
    }
  | {
      kind: 'skill';
      name?: string;
      description?: string;
      modelInvocable: boolean;
    }
  | { kind: 'hooks'; entries: HookEntry[] }
  | { kind: 'mcp'; servers: McpServerRef[] }
  | { kind: 'settings' | 'subagent' | 'command'; detected: true; keys: string[] };

export interface ConfigSource {
  /** `${vendor}:${path}` — stable across re-parses, usable as a React key. */
  id: string;
  vendor: Vendor;
  kind: SourceKind;
  scope: Scope;
  /** POSIX, repo-relative, no leading `./`. */
  path: string;
  /** The directory relative paths and globs resolve against. */
  anchorDir: string;
  /**
   * Three different quantities, deliberately not collapsed. Codex truncates on
   * bytes, Antigravity caps on characters, token estimates are chars/4 — and a
   * file with multi-byte characters gives three different answers.
   */
  bytes: number;
  chars: number;
  tokens: number;
  activation: Activation;
  detail: SourceDetail;
  diagnostics: Diagnostic[];
}

export interface NeverLoads {
  source: ConfigSource;
  reason: string;
}

export interface Resolution {
  /** The file path being simulated, or null for a whole-repo view. */
  targetPath: string | null;
  /** Deterministic — these load. */
  loads: ConfigSource[];
  /** The model decides. Never summed into the total. */
  mayLoad: ConfigSource[];
  neverLoads: NeverLoads[];
  totalTokens: number;
  windowTokens: number;
  /** 0–1. Share of the window gone before the user types anything. */
  windowShare: number;
  diagnostics: Diagnostic[];
}
