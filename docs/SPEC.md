# Preflight — v1 spec

## The problem

Nobody can answer "what does my coding agent actually load when it opens this
repo?" The config is spread across `AGENTS.md` (possibly nested),
`.cursor/rules/*.mdc`, `CLAUDE.md`, `.cursor/hooks.json`, `.cursor/mcp.json`
and skill directories. Several failure modes are completely silent:

- A `.md` file in `.cursor/rules/` is ignored. No warning.
- A `globs:` pattern matching zero files never fires. No warning.
- Malformed YAML frontmatter drops the rule. No warning.
- A user rule contradicting a project rule loses. No warning.
- `CLAUDE.md` and `AGENTS.md` drift apart in repos supporting both.

The result is people writing rules they believe are active and that are not,
then concluding the model "ignores instructions."

## What v1 does

Given a local repo path (dev/CLI) or pasted config files (web), Preflight
reports:

1. **Resolution order** — every source, in precedence order, with what wins.
2. **Token budget** — cost per source and share of the context window consumed
   before the user types anything.
3. **Path simulation** — given a file path, which rules attach and why.
4. **Lint findings** — dead globs, wrong extension, malformed frontmatter,
   unreachable hook scripts, CLAUDE.md/AGENTS.md drift.
5. **Hook script analysis** — a shallow static scan of the `.js`/`.sh` files
   referenced by `hooks.json`, not just the config that references them.

### Why scope grew to include script bodies

Scope was originally config-parsing only. The first real audit
(see [AUDIT.md](AUDIT.md)) found that the highest-impact defect on the machine
was not in any config file — it was one line inside a hook script:

```js
const statePath = path.join(process.cwd(), '.planning', 'STATE.md');
```

A config-only linter reports that hook as healthy: valid JSON, valid event name,
script present and executable. It is nonetheless injecting wrong context into
every session. The lesson generalises — **the config can be perfect while the
thing it points at is broken** — and it is the difference between a linter and
a tool anyone would install.

Deliberately shallow: pattern matching over hook script bodies for a small set
of known-bad idioms. No full AST analysis, no dataflow, no attempt at general
correctness.

## Explicitly out of scope for v1

- GitHub OAuth and private repo access
- Accounts, persistence, teams
- Editing configs — Preflight is read-only
- Formats beyond the five listed above
- Deep static analysis of hook scripts (AST, dataflow, general correctness).
  v1 does pattern matching against a known-bad list, nothing more.
- Upstream-awareness ("this is fixed on main, pending release"). Genuinely
  valuable — the first audit hit exactly this case — but it needs a bug
  database and version resolution. v2 at the earliest.

## Data model sketch

```ts
type SourceKind =
  | 'agents-md' | 'claude-md' | 'cursor-rule' | 'hooks' | 'mcp' | 'skill';

type RuleType = 'always' | 'auto-attached' | 'agent-requested' | 'manual';

interface Source {
  kind: SourceKind;
  path: string;          // repo-relative
  tokens: number;
  ruleType?: RuleType;   // cursor-rule only
  globs?: string[];
  description?: string;
  diagnostics: Diagnostic[];
}

interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;          // e.g. 'dead-glob', 'md-in-rules-dir'
  message: string;
  fix?: string;
}

interface Resolution {
  path: string;                  // the simulated file path
  loaded: Source[];              // deterministic
  mayLoad: Source[];             // agent-requested — non-deterministic
  totalTokens: number;
  windowShare: number;
}
```

Get this model right and the UI is straightforward. It is also the seam that
lets a CLI reuse everything later.

## Build order

1. `lib/parse/mdc.ts` + tests — the four-branch classifier
2. `lib/parse/agents-md.ts` — including nested discovery and hierarchy
3. `lib/resolve/` — glob matching and precedence
4. Minimal UI: paste a config, see the resolution
5. `lib/parse/hooks.ts`, `lib/parse/mcp.ts` — parallelisable, independent
6. Lint rules
7. Deploy

## Test corpus

The useful inputs are already on any developer's machine. The four shapes worth
testing against:

- **A populated `~/.cursor/`** — dozens of commands, agents, hooks, rules, MCP
  config and more than one skill directory. Exercises resolution order.
- **A repo carrying several agent-config dialects at once** — `AGENTS.md`,
  `CLAUDE.md`, and vendor-specific instruction files accumulated over time.
  The hardest real input, and the one that surfaces drift.
- **A repo with a very long instructions file** — a few hundred lines is enough
  to stress the token-budget reporting.
- **A small, clean repo** — the control case. If Preflight reports findings
  here, they are false positives.
