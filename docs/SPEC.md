# Preflight — v1 spec

## The problem

Nobody can answer "what does my coding agent actually load when it opens this
repo?" The configuration is spread across instruction files, rule directories,
hooks, MCP config and skills — and it differs per agent. Several failure modes
are completely silent:

- A `.md` file in `.cursor/rules/` is ignored. No warning.
- A `globs:` pattern matching zero files never fires. No warning.
- Malformed YAML frontmatter drops the rule. No warning.
- **`AGENTS.md` is not read by every agent.** Claude Code reads `CLAUDE.md`.
- Codex silently truncates instructions at 32 KiB; Antigravity caps a rule at
  12,000 characters.
- A hook can exit 0, return well-formed JSON, and still be wrong.

The result is people writing rules they believe are active, and concluding the
model ignores instructions.

## What v1 does

Given a repository (a local path via the CLI, or pasted files in the browser),
Preflight reports:

1. **Resolution** — every source sorted into Loads / May load / Never loads,
   each with a reason.
2. **Token budget** — cost per source and share of a *named* context window.
3. **Path simulation** — given a file path, which rules attach and why.
4. **Lint findings** — silent failures, per the diagnostic catalog.
5. **Hook script analysis** — a shallow scan of the scripts `hooks.json` points
   at, not just the config that points at them.

### Why scope includes script bodies

Originally this was config parsing only. The first real audit
(see [AUDIT.md](AUDIT.md)) found that the highest-impact defect was not in any
config file — it was one line inside a hook script:

```js
const statePath = path.join(process.cwd(), '.planning', 'STATE.md');
```

A config-only linter reports that hook as healthy: valid JSON, valid event name,
script present and executable. It was nonetheless injecting wrong context into
every session. **The config can be perfect while the thing it points at is
broken** — and that is the difference between a linter and a tool anyone
installs.

## Vendors

Instructions and rules are parsed in depth for Cursor, Claude Code, Codex and
Antigravity. Hooks, MCP and skills are detected and shallowly parsed. The depth
contract is enforced by the `SourceDetail` union below, not by this sentence.
See [VENDORS.md](VENDORS.md) for the matrix, including the deliberately empty
cells.

## Out of scope for v1

- GitHub OAuth and private repo access
- Accounts, persistence, teams
- Editing configuration — Preflight is read-only
- Deep static analysis of hook scripts. v1 matches a known-bad list, nothing more
- Reading MCP `env`, `args` or headers — they carry tokens
- Upstream awareness ("this is fixed on main, pending release"). Valuable, and it
  needs a bug database and version resolution. v2 at the earliest

## Data model

Three axes are kept separate, because conflating them is what turns a
multi-vendor tool into a pile of special cases:

```ts
type Vendor = 'cursor' | 'claude-code' | 'codex' | 'antigravity';

type SourceKind =
  | 'instructions' | 'rule' | 'skill'
  | 'subagent' | 'command' | 'hooks' | 'mcp' | 'settings';

// Only scopes observable from a repository scan.
type Scope = 'user' | 'project' | 'nested' | 'local' | 'unknown';

type Activation =
  | { mode: 'always' }
  | { mode: 'glob'; globs: string[] }
  | { mode: 'model-decided'; description: string }
  | { mode: 'manual'; invocation: string };

interface ConfigSource {
  id: string;                 // `${vendor}:${path}`
  vendor: Vendor;
  kind: SourceKind;
  scope: Scope;
  path: string;               // POSIX, repo-relative
  anchorDir: string;          // what globs and relative paths resolve against
  bytes: number;              // three different quantities, deliberately
  chars: number;              // not collapsed into one
  tokens: number;
  activation: Activation;
  detail: SourceDetail;
  diagnostics: Diagnostic[];
}
```

### The depth contract, in the type system

```ts
type SourceDetail =
  | { kind: 'instructions'; body: string; imports: ImportRef[]; truncatedAtBytes?: number }
  | { kind: 'rule'; ruleType: RuleType; globs?: string[]; description?: string; body: string }
  | { kind: 'skill'; name?: string; description?: string; modelInvocable: boolean }
  | { kind: 'hooks'; entries: HookEntry[] }
  | { kind: 'mcp'; servers: McpServerRef[] }
  | { kind: 'settings' | 'subagent' | 'command'; detected: true; keys: string[] };
```

The last arm *is* the shallow decision. Deepening a kind later means the compiler
lists every call site that has to change.

### Three things the model deliberately does not carry

- **`precedence: number`.** A single integer implies a total order across vendors
  that does not exist, and invites the UI to assert a resolution that is wrong.
  Ordering is a per-vendor comparator; when it cannot order two sources the
  resolver emits `precedence-unknown`. That is what makes Antigravity's
  undocumented `GEMINI.md` / `AGENTS.md` ordering representable instead of
  guessed.
- **`combine` / `loadTiming` on the source.** They are pure functions of
  `(vendor, kind, scope)`, so they live on the `VendorProfile`. On the source,
  every parser would have to know vendor policy.
- **A single `size` field.** Codex truncates on bytes, Antigravity caps on
  characters, windows are counted in tokens, and a file with multi-byte
  characters gives three different answers.

## Architecture

```
lib/types.ts       the model above
lib/diagnostics.ts closed set of findings, each with a catalog entry
lib/fs/            FileReader port. MemoryReader backs tests AND the browser.
lib/vendors/       one declarative profile per agent
lib/parse/         pure parsers — strings in, plain data out
lib/discover/      one walk, driven by a profile
lib/resolve/       glob matching, precedence, budget
lib/lint/          rules that need more than one file
```

`lib/fs/node.ts` is the only file permitted to import `fs`, enforced by an eslint
rule *and* `lib/fs/boundary.test.ts`. The duplication is deliberate: an eslint
block can be edited away, a test cannot.

## Build order

1. `lib/types.ts`, `lib/fs/` — the seam everything else depends on
2. `lib/parse/mdc.ts` + `frontmatter.ts` — the four-branch classifier
3. `lib/resolve/` — glob, precedence, budget
4. UI over Cursor only — paste a config, see the resolution
5. `lib/vendors/` — the other three agents behind the same UI
6. `lib/parse/{hooks,mcp,skills}.ts` and `lib/lint/`
7. CI, deploy

## Test corpus

The useful inputs are already on any developer's machine, and four shapes are
worth testing against: a populated agent config directory; a repo carrying
several agent-config dialects at once; a repo with a very long instructions file;
and a small clean repo as the control — if Preflight reports findings there, they
are false positives.

`lib/samples.ts` encodes four of these as virtual repositories, shared by the UI
and the golden tests so a demo that looks right and a test that passes cannot
drift apart.
