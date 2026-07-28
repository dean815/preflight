# Vendor support

What Preflight reads for each agent, and — as importantly — what it deliberately
does not. Empty cells are decisions, not omissions.

Verified against official documentation, July 2026.

## Matrix

| | Cursor | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- | --- |
| **Instructions** | `AGENTS.md` (nested) | `CLAUDE.md`, `CLAUDE.local.md` (nested) | `AGENTS.override.md` → `AGENTS.md` → `TEAM_GUIDE.md` → `.agents.md` | `GEMINI.md`, `AGENTS.md` |
| **Rules** | `.cursor/rules/**/*.mdc` | `.claude/rules/**/*.md` | — | `.agents/rules/**/*.md` |
| **Rule dialect** | four-branch frontmatter | `paths:` globs | — | `paths:` globs |
| **`@path` imports** | — | ✅ depth 4 | — | — |
| **Byte/char cap** | — | — | 32 KiB combined | 12,000 chars per rule |
| **Hooks** | detected | detected | detected | detected |
| **MCP** | detected | detected | detected | detected |
| **Skills** | detected | detected | detected | detected |
| **Subagents / commands** | — | detected | — | — |
| **Precedence documented** | ✅ | ✅ | ✅ | ⚠️ partly |

**Parsed** means the contents are read and reasoned about. **Detected** means the
file is found, reported and counted, but its contents are out of scope for v1 —
enforced by the `SourceDetail` union in `lib/types.ts` rather than by this table.

## The finding that motivated multi-vendor support

**Claude Code does not read `AGENTS.md`.** It reads `CLAUDE.md`.

`AGENTS.md` has become a genuine cross-vendor convention — there is a spec at
[agents.md](https://agents.md/), and Cursor, Codex and Antigravity all read it.
A team that standardises on it can reasonably believe they are done. Claude Code
gets nothing, and nothing anywhere says so.

The documented workaround is a `CLAUDE.md` containing `@AGENTS.md`, or a symlink.
Preflight checks for that bridge before reporting, and it uses the same
import scanner the parser uses — so an `@AGENTS.md` shown inside a code fence,
which is documentation about the workaround rather than the workaround itself,
does not count.

## Per-vendor notes

### Cursor
Rule precedence is Team → Project → User, earlier wins. A `.md` file in
`.cursor/rules/` is ignored outright — the extension must be `.mdc` and
frontmatter is mandatory. User Rules apply to Agent chat but not to inline edit.

### Claude Code
Instruction files walk **up** from the working directory and concatenate
root-down, so files nearer the working directory are read last. `@path` imports
resolve relative to the file containing them — not the repository root, which is
the assumption that quietly produces an empty context. Code spans and fenced
blocks are skipped. The chain stops after four hops.

### Codex
Takes **at most one** instruction file per directory, preferring
`AGENTS.override.md`. Walks from the project root down to the working directory
and concatenates, stopping once the combined size reaches 32 KiB — silently. In a
deep monorepo that means the leaf file, usually the most specific one, is the one
that disappears.

MCP servers are configured under `[mcp_servers.<id>]` in `config.toml`, not JSON.

### Antigravity
Reads both `GEMINI.md` and `AGENTS.md`. **Which one wins when they conflict is
not documented anywhere Google publishes.** Third-party write-ups assert that
`GEMINI.md` takes priority; no official source confirms it. Preflight reports
`precedence-unknown` instead of picking a side.

Rules are capped at 12,000 characters each. There is no `.antigravity/`
directory — the product reuses the Gemini namespace, and MCP config is
`mcp_config.json` rather than `mcp.json`.

## Adding a vendor

Add a `VendorProfile` to `lib/vendors/index.ts`. Where files live, which
filenames are honoured, how they combine and where they truncate are all data.
Only four things needed vendor-specific code: Cursor's `.mdc` classifier, Claude
Code's imports, Codex's one-file-per-directory pick, and the caps.

If the vendor does not publish its resolution order, set
`confidence: 'unknown'`. Reporting a gap is better than being caught guessing.
