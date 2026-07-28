import type { Combine, LoadTiming, SourceKind, Vendor } from '../types';

/**
 * What one agent reads, as data.
 *
 * The four vendors differ in where files live, which filenames they honour, how
 * multiple files combine, and where they truncate. Almost none of that needs
 * code — it needs a table. Only four things genuinely need vendor-specific
 * logic: Cursor's `.mdc` classifier, Claude Code's `@path` imports, Codex's
 * at-most-one-file-per-directory pick, and the byte/char caps.
 */

export interface InstructionSpec {
  /**
   * Filenames read as instructions, in per-directory preference order.
   * Codex checks AGENTS.override.md before AGENTS.md and takes only the first.
   */
  filenames: readonly string[];
  /** `first-match` = at most one file per directory (Codex). `all` = every match. */
  perDirectory: 'first-match' | 'all';
  /** Are files in subdirectories read at all? */
  nested: boolean;
  combine: Combine;
  loadTiming: LoadTiming;
  /** Hard truncation across the combined set, in bytes. Codex: 32 KiB. */
  maxBytes?: number;
  /** Does this vendor follow `@path` imports inside instruction files? */
  imports?: { maxDepth: number };
}

export interface RuleDirSpec {
  /** Directory, no trailing slash. */
  dir: string;
  /** The extension that actually loads. */
  extension: string;
  /**
   * Extensions that look plausible in this directory and are silently ignored.
   * Cursor ignores `.md` in `.cursor/rules/` — the headline silent failure.
   */
  ignoredExtensions?: readonly string[];
  /** Per-file character cap. Antigravity: 12,000. */
  maxChars?: number;
  /** `mdc` = Cursor's four-branch frontmatter; `paths` = a `paths:` glob list. */
  dialect: 'mdc' | 'paths';
}

export interface DetectedSpec {
  /** Glob against the repo listing. */
  glob: string;
  kind: SourceKind;
  /** Shown in the UI so "detected, not parsed" is explicit rather than implied. */
  label: string;
}

export interface VendorProfile {
  vendor: Vendor;
  label: string;
  instructions: InstructionSpec;
  ruleDirs: readonly RuleDirSpec[];
  /** Recognised and reported, deliberately not parsed in v1. */
  detected: readonly DetectedSpec[];
  /**
   * How well documented this vendor's resolution order is. `unknown` means the
   * vendor does not publish it — reported as a diagnostic rather than guessed.
   */
  confidence: 'documented' | 'observed' | 'unknown';
  notes: readonly string[];
}
