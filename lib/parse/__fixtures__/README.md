# Fixtures

These files are inputs for the parser tests. Several are **deliberately
broken** — the broken ones are the point of the product, so they are fixtures,
not mistakes.

| File                    | Exercises                                          |
| ----------------------- | -------------------------------------------------- |
| `always.mdc`            | `alwaysApply: true` → always                       |
| `glob.mdc`              | `alwaysApply: false` + `globs` → auto-attached     |
| `commas.mdc`            | comma-separated `globs` string → two patterns      |
| `single-glob.mdc`       | one glob, no comma — normalizeGlobs regression     |
| `braces.mdc`            | `src/**/*.{ts,tsx}` stays one pattern              |
| `braces-and-list.mdc`   | brace glob + list comma → two patterns             |
| `described.mdc`         | `alwaysApply: false` + `description` → agent-requested |
| `manual.mdc`            | neither → manual                                   |
| `both.mdc`              | `alwaysApply: true` **and** globs — globs must be ignored |
| `malformed.mdc`         | unterminated YAML → diagnostic, no throw           |
| `no-frontmatter.mdc`    | body only → diagnostic                             |
| `wrong-extension.md`    | a `.md` in a rules dir → Cursor ignores it silently |
