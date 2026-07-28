# Preflight

**See what your coding agent actually loads — before it takes off.**

Point Preflight at a repository and it resolves the full agent context — the
instruction files, rule directories, hooks, MCP config and skills — then reports
the resolution order, what each source costs, and the parts that are failing
silently.

## Why it exists

Agent configuration fails quietly. There is no error, no warning, and nothing in
the UI to tell you:

- a `.md` file in `.cursor/rules/` is ignored — the extension must be `.mdc`
- a `globs:` pattern matching zero files never fires
- malformed YAML frontmatter drops a rule entirely
- a user rule contradicting a project rule loses on precedence
- **`AGENTS.md` is not read by every agent** — Claude Code reads `CLAUDE.md`, so a
  repo carrying only `AGENTS.md` gives it nothing

The result is people writing rules they believe are active, and concluding the
model ignores instructions.

## What it found on the first real run

Pointed at one ordinary, fully-updated machine, the parser surfaced four issues —
all reproduced, two later corroborated by open upstream bug reports. The headline
one is written up in [`docs/AUDIT.md`](docs/AUDIT.md):

A widely-used framework's session hook resolved its state file from
`process.cwd()`. Because user hooks run with the working directory set to
`~/.cursor` rather than the workspace, the check always failed — so every agent
session in every tracked project opened by being told there was no workflow.

The hook exits `0` and returns well-formed JSON, so no fail-open safeguard ever
engages. There is no error to catch. That is the class of defect Preflight exists
to find, and it's why the tool reads hook *scripts* rather than only the config
that references them.

## Vendors

Instruction files and rules are parsed in depth for Cursor, Claude Code, Codex and
Antigravity. Hooks, MCP and skills are detected and reported, not deeply parsed —
the depth contract is enforced in the type system, not just documented. See
[`docs/VENDORS.md`](docs/VENDORS.md) for the support matrix, including the cells
that are deliberately empty.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # typecheck + lint + test
```

## Layout

```
lib/types.ts     the shared model — ConfigSource and the SourceDetail union
lib/fs/          FileReader port. MemoryReader backs both tests and the web UI,
                 which is why the browser build needs no server code.
lib/vendors/     one declarative profile per agent
lib/parse/       pure parsers — strings in, plain data out. No fs, no React.
lib/resolve/     glob matching, precedence, token budget
lib/lint/        one file per rule
app/ components/ Next.js App Router — presentation only
```

The `fs` ban in `lib/` is enforced by an eslint rule and a test, not by a comment.
`lib/fs/node.ts` is the single exception and exists for the CLI.

## The lab

Preflight is the reference implementation for
[**the Five Gears lab**](https://dean815.github.io/building-with-cursor-lab/) — which
walks you from an empty directory to something equivalent, while teaching Cursor
to developers coming from Claude Code.
[`docs/LAB-MAP.md`](docs/LAB-MAP.md) maps each module to the files it produces.

## Status

In progress. See [`docs/SPEC.md`](docs/SPEC.md) for scope and build order, and
[`docs/SECURITY-NOTES.md`](docs/SECURITY-NOTES.md) for the dependency-audit state.

## License

MIT
