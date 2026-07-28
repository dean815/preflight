# Preflight

**See what your coding agent actually loads — before it takes off.**

Point Preflight at a repository and it resolves the full agent context:
`AGENTS.md` and every nested one, `.cursor/rules/*.mdc`, `CLAUDE.md`,
`.cursor/hooks.json`, `.cursor/mcp.json`, and skills. Then it shows you the
resolution order, the token cost, and — the useful part — everything that is
failing silently.

Silent failures it catches:

- `.md` files in `.cursor/rules/`, which Cursor ignores without a warning
- `globs:` patterns that match zero files in the repo
- malformed YAML frontmatter that drops a rule entirely
- user rules contradicting project rules, which lose on precedence
- `CLAUDE.md` / `AGENTS.md` drift in repos that support both

## Status

Early. See [`docs/SPEC.md`](docs/SPEC.md) for scope and build order.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test
npm run typecheck
```

`lib/parse/` is a pure library — strings in, plain data out, no `fs` and no
React — so it can be reused by a CLI later and unit-tested without fixtures on
disk.
