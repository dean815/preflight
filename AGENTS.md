# Preflight

A read-only tool that resolves what a coding agent actually loads for a given
repository — and flags the parts that fail silently.

## Run

```bash
npm run dev        # http://localhost:3000
npm test           # vitest
npm run typecheck  # tsc --noEmit
npm run lint
```

## Architecture

- `lib/parse/` — pure parsing library. **No `fs`, no React, no Next imports.**
  Takes file contents as strings, returns plain data. This is the part that has
  to be right; everything else is presentation.
- `lib/resolve/` — takes parsed sources plus a file path, returns what loads
  and why.
- `app/` — Next.js App Router. Presentation only; no parsing logic here.

## Conventions

- TypeScript strict. No `any` in `lib/`.
- Parsers return diagnostics, they never throw. Malformed input is expected
  input — it is literally what this tool exists to find.
- Every supported config format needs a fixture in `lib/parse/__fixtures__/`
  and a test for its malformed case.
- Token counts go through the counter interface in `lib/tokens.ts`. Never
  inline the arithmetic.

## Domain notes the model gets wrong

Cursor resolves a `.mdc` rule to one of four types from its frontmatter:

| Frontmatter                            | Type            |
| -------------------------------------- | --------------- |
| `alwaysApply: true`                    | always          |
| `alwaysApply: false` + `globs`         | auto-attached   |
| `alwaysApply: false` + `description`   | agent-requested |
| neither                                | manual          |

When `alwaysApply: true`, `globs` and `description` are ignored entirely.

`globs` may be a YAML string **or** a YAML array. A string value can list
multiple patterns separated by commas — `globs: a/**/*.ts, b/**/*.ts` is two
patterns, not one. Split on commas, trim, drop empties. Treating the whole
string as a single pattern is a silent miss (this repo's own `parser.mdc`
uses the comma form).

Comma is overloaded: it also separates alternatives inside brace expansion
(`src/**/*.{ts,tsx}`). Only split at brace depth 0. Splitting naively on every
comma turns that into `src/**/*.{ts` and `tsx}` — two dead globs that match
nothing. That silent miss is exactly the defect Preflight exists to catch;
emit `dead-glob-suspect` when a parsed pattern has unbalanced `{` / `}`.

Agent-requested rules are **non-deterministic** — the model decides from the
description. Report them as "may load", never "loads".

Precedence when rules conflict: Team → Project → User, earlier wins.

Plain `.md` files in `.cursor/rules/` are ignored by Cursor with no warning.
Detecting that is a headline feature, not an edge case.
