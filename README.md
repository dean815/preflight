# Preflight

**See what your coding agent actually loads — before it takes off.**

📘 **[Five Gears — the lab](https://dean815.github.io/preflight/)** · 🔧 the tool it builds is this repo

---

## Two things live here

**[The lab](https://dean815.github.io/preflight/)** — a hands-on course for learning
Cursor's five interaction modes, built around the idea that most people use one
of them for everything. Twelve modules, a searchable migration table for anyone
arriving from a terminal-based agent, and a live rule-resolution simulator. It
teaches by shipping a real tool rather than by walking through a feature list.

**Preflight** — the tool the lab builds. Point it at a repository and it resolves
what a coding agent actually loads: `AGENTS.md` and every nested one,
`.cursor/rules/*.mdc`, `CLAUDE.md`, `hooks.json`, `mcp.json`, skills. Then it
reports resolution order, token cost, and the things that are failing silently.

## Why it exists

Agent configuration fails quietly. There is no error, no warning, and no
indication in the UI:

- `.md` files in `.cursor/rules/` are ignored — the extension must be `.mdc`
- a `globs:` pattern matching zero files never fires
- malformed YAML frontmatter drops a rule entirely
- a user rule contradicting a project rule loses on precedence
- `CLAUDE.md` and `AGENTS.md` drift apart in repos that support both

The result is people writing rules they believe are active, and concluding the
model ignores instructions.

## What it found on the first real run

Pointing the parser at one ordinary, fully-updated machine surfaced four issues,
all reproduced and verified. Two were then corroborated by open upstream bug
reports. The headline one is in [`docs/AUDIT.md`](docs/AUDIT.md):

A widely-used agent framework's session hook resolved its state file from
`process.cwd()`. Because user hooks run with the working directory set to
`~/.cursor` rather than the workspace, the check always failed — so every agent
session in every tracked project opened by being told there was no workflow.

The hook exits `0` and returns well-formed JSON, so no fail-open safeguard ever
engages. There is no error to catch. That is the class of defect Preflight
exists to find, and it is why the tool reads hook *scripts* and not just the
config that references them.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # typecheck + lint + test
```

## Layout

```
lib/parse/      pure parsing library — strings in, plain data out.
                No fs, no React, so a CLI can reuse it untouched.
lib/tokens.ts   swappable token-counting seam
app/            Next.js App Router — presentation only
docs/index.html the lab (served by GitHub Pages)
docs/SPEC.md    scope, data model, build order
docs/AUDIT.md   the audit that produced the lint rules
```

## Status

Early. The `.mdc` parser and its classifier are implemented and tested; the
remaining source formats and the UI are in progress. See
[`docs/SPEC.md`](docs/SPEC.md) for scope and build order, and
[`docs/SECURITY-NOTES.md`](docs/SECURITY-NOTES.md) for the dependency-audit
state.

## License

MIT
