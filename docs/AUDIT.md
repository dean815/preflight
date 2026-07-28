# Audit: `~/.cursor` — 2026-07-28

First real input for Preflight, and the origin of its lint rules. Target is the
author's own Cursor 3.13.21 config with GSD 1.8.0 installed.

Every finding below was verified by direct reproduction. Findings that could not
be reproduced are listed at the bottom as corrections.

---

## 1. GSD's Cursor hooks inject wrong context into every session

**Severity: critical. Upstream bug in GSD 1.8.0.**

Three hook scripts resolve the workflow state file from the process working
directory:

```js
// ~/.cursor/hooks/gsd-cursor-session-start.js:44
const statePath = path.join(process.cwd(), '.planning', 'STATE.md');
```

Same line in `gsd-cursor-stop.js:36` and `gsd-cursor-subagent-start.js:43`.

Cursor runs **user** hooks with the working directory set to `~/.cursor`, not
the workspace. `~/.cursor/.planning/` does not exist, so the check always fails.

### Reproduction

Identical script, identical payload, only CWD differs. The payload's
`workspace_roots` points at a project containing a 7,992-byte `STATE.md`.

```bash
PAYLOAD='{"hook_event_name":"sessionStart","workspace_roots":["/Users/deanhicks/claude/career-ops-private"]}'

cd ~/.cursor && echo "$PAYLOAD" | node ~/.cursor/hooks/gsd-cursor-session-start.js
# {"additional_context":"gsd- no .planning/ workflow found — run /gsd-new-project to start a tracked workflow."}

cd ~/claude/career-ops-private && echo "$PAYLOAD" | node ~/.cursor/hooks/gsd-cursor-session-start.js
# {"additional_context":"gsd- .planning/STATE.md is present — review the current phase and any blockers before acting."}
```

### Why this is worse than a broken hook

Nothing fails. The hook exits 0 and returns well-formed JSON, so Cursor's
fail-open behaviour never engages — there is no error to open on. Every agent
session in every GSD-tracked project opens by being told there is no workflow
and it should run `/gsd-new-project`. The failure is silent, confident and
wrong, which is strictly worse than a crash.

### The fix

`workspace_roots` is in the documented input schema and is named in the script's
own header comment on line 11. The scripts receive the correct path and discard
it.

```js
const root = (input.workspace_roots && input.workspace_roots[0]) || process.cwd();
const statePath = path.join(root, '.planning', 'STATE.md');
```

`hooks.json` entries carry `"gsd-managed": true`, and the manifest lists
`hooks-json.cjs` / `hooks-surface.cjs` as the generators, so a local edit is
overwritten by the next `/gsd-update`.

### Upstream status — already fixed, not yet released

Checked before filing anything. Do **not** open an issue; it would be a
duplicate.

- [#2587](https://github.com/open-gsd/gsd-core/issues/2587) (closed) — same bug,
  same diagnosis, same proposed fix (`workspace_roots` over `cwd`).
- [#2680](https://github.com/open-gsd/gsd-core/pull/2680) (merged 2026-07-26) —
  the fix. Covers all three scripts, adds `hooks/lib/cursor-workspace.js` and a
  regression test.

| event | date |
| --- | --- |
| v1.8.0 released | 2026-07-22 |
| #2680 merged to main | 2026-07-26 |

v1.8.0 is the latest release, so an up-to-date install still carries the bug.
Options: wait for the next release, or install from `main`.

**This is itself a product insight.** Preflight found a real defect in a current,
fully-updated install of a popular framework — and the defect was already fixed
upstream in unreleased code. A config linter that knew about upstream state
could say "this is fixed on main, pending release" instead of just "this is
broken." Noted for v2; out of scope for v1.

### Related, lower severity

- No hook sets `failClosed`, `timeout`, `matcher` or `loop_limit`.
  `preToolUse`/`postToolUse` spawn a node process on **every tool call** with no
  timeout.
- All six scripts ship with an unexpanded `{{GSD_VERSION}}` placeholder on
  line 2.
- All six pin an absolute nvm path
  (`~/.nvm/versions/node/v22.22.2/bin/node`). Currently valid, but `nvm install`
  of a newer version plus removal of 22.22.2 breaks all six — silently, for the
  same fail-open reason.

---

## 2. `deepctl.mdc` is four skills concatenated into one rule

**Severity: high.**

`~/.cursor/rules/deepctl.mdc` is 30,293 bytes and contains four separate
Deepgram `SKILL.md` documents pasted end to end:

```
line   2: name: api
line 206: name: docs
line 299: name: setup-mcp
line 486: name: starters
```

Only lines 1–9 are parsed as rule frontmatter. The other three `---` blocks are
literal body text delivered to the model as prose.

Two independent problems:

1. **Wrong schema.** `name:` is a `SKILL.md` field, not a rule field. This is a
   misfiled skill bundle, not a rule.
2. **Non-deterministic loading.** No `alwaysApply`, no `globs`, `description`
   present → resolves to **agent-requested**. The model decides from the
   description whether to load it. A 7.4k-token payload that may or may not
   appear is not something to build on.

**Measured, not estimated.** Preflight's own parser now reports this file as
`agent-requested`, **7,411 tokens**, tripping `rule-schema-mismatch`,
`multi-frontmatter-body` and `nondeterministic-heavyweight` simultaneously.

Note the 30,293 bytes vs 7,411 tokens discrepancy: char/4 gives 7,411 while
byte/4 gives 7,573, because the file contains multi-byte UTF-8 characters. Bytes,
characters and tokens are three different quantities, and a tool that reports a
context budget should be explicit about which one it means. Currently: characters
÷ 4, via the `TokenCounter` seam in `lib/tokens.ts`.

Compounding: the gating description covers only the `api` document, so the model
decides based on roughly a quarter of what it actually gets.

---

## 3. Zero MCP servers configured in Cursor

**Severity: medium.**

```
~/.cursor/mcp.json  →  {"mcpServers": {}}   (22 bytes)
~/.claude.json      →  6 servers
```

Claude Code has `linear-server`, `linkedin`, `logic-pro`, `n8n`, `raindrop`,
`robinhood-trading`. Cursor has none. Any workflow depending on those tools
silently loses them on the Cursor side.

---

## 4. `/gsd-*` commands are doubled in Cursor's `/` menu

**Severity: medium. Known-open upstream bug, independently reproduced here.**

`~/.cursor/commands/` (71 files) and `~/.cursor/skills/` (71 directories) hold
the same GSD entry points twice. Overlap is exactly 100%: every command has a
same-named skill, with byte-identical bodies. De-duplication relies on
`user-invocable: false` in the skill frontmatter — a field that is **not** in
Cursor's documented `SKILL.md` schema, so Cursor ignores it and shows both.

Matches [#2644](https://github.com/open-gsd/gsd-core/issues/2644), open:
*"#2341 fix (#2386) is a no-op on 1.8.0 — Cursor ignores `user-invocable`, every
`/gsd-*` still doubled in the `/` menu."*

Also worth tracking: [#2717](https://github.com/open-gsd/gsd-core/issues/2717),
open — cursor/windsurf/codex stage `.js` hooks with no CommonJS marker, so
`require` is undefined under an ESM config root. Directly relevant to the six
hook scripts audited above.

---

## Corrections to earlier assumptions

Recorded because being wrong here is the point of verifying.

- **`skills-cursor/` is not orphaned.** Initially assumed to be user content
  outside a discovery path and therefore inert. It is a Cursor-managed built-in
  skills directory.
- **`~/.cursor/agents/` is not inert.** It is a real user-level subagent
  discovery path. Cursor's built-in subagent type list is not exhaustive.
- **Claude Code has 6 file-configured MCP servers, not 7.**

---

## Preflight's first six lint rules

Derived directly from the above. This is the v1 lint set.

| id | detects | severity | detection |
| --- | --- | --- | --- |
| `hook-cwd-assumption` | hook script resolving workspace paths from `process.cwd()` while `workspace_roots` is available | critical | static scan of hook script bodies for `process.cwd()` near a path join |
| `rule-schema-mismatch` | rule frontmatter using `SKILL.md` fields (`name`, `paths`, `disable-model-invocation`) | high | key-set diff against the rule schema `{alwaysApply, description, globs}` |
| `multi-frontmatter-body` | more than one `---` frontmatter block in a single rule file | high | count `^---$` fences; >2 means concatenated documents |
| `nondeterministic-heavyweight` | agent-requested rule above a token threshold (default 2,000) | high | classify type, then compare token estimate |
| `hook-no-failclosed` | security-relevant hook without `failClosed: true` | medium | inspect `hooks.json` entries by event name |
| `mcp-surface-gap` | MCP servers configured for one agent but not another in the same environment | medium | diff `~/.cursor/mcp.json` against `~/.claude.json` |

Two of these — `hook-cwd-assumption` and `multi-frontmatter-body` — came
directly from finding real bugs in a widely-used third-party framework on the
first repo the tool was pointed at. That is the argument for the product.
