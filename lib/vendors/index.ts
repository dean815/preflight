import type { Vendor } from '../types';
import type { VendorProfile } from './profile';

/**
 * The four agents, as data.
 *
 * Sources: cursor.com/docs, code.claude.com/docs, learn.chatgpt.com/docs,
 * antigravity.google/docs. Verified July 2026. Where a vendor does not publish
 * something, `confidence` says so and the resolver emits `precedence-unknown`
 * rather than inventing an answer.
 */

const CURSOR: VendorProfile = {
  vendor: 'cursor',
  label: 'Cursor',
  instructions: {
    filenames: ['AGENTS.md'],
    perDirectory: 'all',
    nested: true,
    combine: 'concat',
    loadTiming: 'startup',
  },
  ruleDirs: [
    {
      dir: '.cursor/rules',
      extension: '.mdc',
      // The single most common silent failure in Cursor.
      ignoredExtensions: ['.md'],
      dialect: 'mdc',
    },
  ],
  detected: [
    { glob: '.cursor/hooks.json', kind: 'hooks', label: 'Cursor hooks' },
    { glob: '.cursor/mcp.json', kind: 'mcp', label: 'Cursor MCP' },
    { glob: '.cursor/skills/*/SKILL.md', kind: 'skill', label: 'Cursor skill' },
    { glob: '.agents/skills/*/SKILL.md', kind: 'skill', label: 'Shared skill' },
  ],
  confidence: 'documented',
  notes: [
    'Rule precedence is Team → Project → User, earlier wins.',
    'User Rules apply to Agent chat but not to inline edit (⌘K).',
  ],
};

const CLAUDE_CODE: VendorProfile = {
  vendor: 'claude-code',
  label: 'Claude Code',
  instructions: {
    // Deliberately does NOT include AGENTS.md. This is the finding.
    filenames: ['CLAUDE.md', 'CLAUDE.local.md'],
    perDirectory: 'all',
    nested: true,
    combine: 'concat',
    loadTiming: 'startup',
    imports: { maxDepth: 4 },
  },
  ruleDirs: [{ dir: '.claude/rules', extension: '.md', dialect: 'paths' }],
  detected: [
    { glob: '.claude/settings.json', kind: 'settings', label: 'Claude Code settings' },
    { glob: '.claude/settings.local.json', kind: 'settings', label: 'Local settings' },
    { glob: '.mcp.json', kind: 'mcp', label: 'Project MCP' },
    { glob: '.claude/skills/*/SKILL.md', kind: 'skill', label: 'Claude Code skill' },
    { glob: '.claude/agents/*.md', kind: 'subagent', label: 'Subagent' },
    { glob: '.claude/commands/*.md', kind: 'command', label: 'Slash command' },
  ],
  confidence: 'documented',
  notes: [
    'Reads CLAUDE.md, not AGENTS.md. A repo carrying only AGENTS.md gives it nothing.',
    'The documented workaround is a CLAUDE.md containing @AGENTS.md, or a symlink.',
    'Files walk up from the working directory and concatenate root-down.',
    '@path imports resolve relative to the containing file, up to 4 hops.',
  ],
};

const CODEX: VendorProfile = {
  vendor: 'codex',
  label: 'Codex',
  instructions: {
    // At most one per directory, in this order.
    filenames: ['AGENTS.override.md', 'AGENTS.md', 'TEAM_GUIDE.md', '.agents.md'],
    perDirectory: 'first-match',
    nested: true,
    combine: 'concat',
    loadTiming: 'startup',
    // project_doc_max_bytes. Past this, later files are silently dropped.
    maxBytes: 32 * 1024,
  },
  ruleDirs: [],
  detected: [
    { glob: '.codex/config.toml', kind: 'settings', label: 'Codex config (TOML)' },
    { glob: '.agents/skills/*/SKILL.md', kind: 'skill', label: 'Shared skill' },
  ],
  confidence: 'documented',
  notes: [
    'Takes at most one instruction file per directory, preferring AGENTS.override.md.',
    'Walks from the project root down to the working directory.',
    'Stops adding files once the combined size reaches 32 KiB — silently.',
    'MCP servers live under [mcp_servers.<id>] in config.toml, not JSON.',
  ],
};

const ANTIGRAVITY: VendorProfile = {
  vendor: 'antigravity',
  label: 'Antigravity',
  instructions: {
    filenames: ['GEMINI.md', 'AGENTS.md'],
    perDirectory: 'all',
    // Nesting behaviour is not documented for this vendor.
    nested: false,
    combine: 'concat',
    loadTiming: 'startup',
  },
  ruleDirs: [
    { dir: '.agents/rules', extension: '.md', maxChars: 12_000, dialect: 'paths' },
    { dir: '.agent/rules', extension: '.md', maxChars: 12_000, dialect: 'paths' },
  ],
  detected: [
    { glob: '.agents/mcp_config.json', kind: 'mcp', label: 'Antigravity MCP' },
    { glob: '.agents/hooks.json', kind: 'hooks', label: 'Antigravity hooks' },
    { glob: '.agents/skills/*/SKILL.md', kind: 'skill', label: 'Shared skill' },
  ],
  // GEMINI.md vs AGENTS.md precedence is not published. Do not guess it.
  confidence: 'unknown',
  notes: [
    'Reads both GEMINI.md and AGENTS.md. Which wins on conflict is undocumented.',
    'Rules are capped at 12,000 characters each; the rest is dropped.',
    'MCP config is mcp_config.json, not mcp.json.',
    'There is no .antigravity/ directory — it reuses the Gemini namespace.',
  ],
};

export const VENDORS: Record<Vendor, VendorProfile> = {
  cursor: CURSOR,
  'claude-code': CLAUDE_CODE,
  codex: CODEX,
  antigravity: ANTIGRAVITY,
};

export const ALL_VENDORS: readonly Vendor[] = [
  'cursor',
  'claude-code',
  'codex',
  'antigravity',
];

export type { VendorProfile } from './profile';
