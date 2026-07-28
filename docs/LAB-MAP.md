# Lab map

Which module of [Five Gears](https://dean815.github.io/building-with-cursor-lab/) produces
which file in this repository.

This exists so the claim "following the lab gets you this repo" is checkable
rather than asserted. `scripts/verify-lab-map.mjs` enforces two things: every
path listed here exists, and every tracked source file appears in exactly one
module — no gaps, no duplicates, nothing the lab never accounts for.

| Module | Produces |
| --- | --- |
| **03** — Wire up your setup | `package.json` · `tsconfig.json` · `next.config.ts` · `postcss.config.mjs` · `eslint.config.mjs` · `vitest.config.ts` · `.gitignore` · `AGENTS.md` · `app/globals.css` · `app/layout.tsx` · `app/favicon.ico` · `.cursor/hooks.json` · `.cursor/hooks/format.sh` · `.cursor/hooks/guard.sh` |
| **04** — Plan mode → spec | `docs/SPEC.md` |
| **05** — First vertical slice | `lib/types.ts` · `lib/diagnostics.ts` · `lib/tokens.ts` · `lib/tokens.test.ts` · `lib/parse/frontmatter.ts` · `lib/parse/mdc.ts` · `lib/parse/mdc.test.ts` · `lib/parse/__fixtures__/*` |
| **06** — Tab drills | *(no new files — the drills extend module 05's test file)* |
| **07** — Rules that earn their keep | `.cursor/rules/parser.mdc` · `.cursor/rules/lib-boundary.mdc` |
| **08** — The browser loop | `lib/fs/reader.ts` · `lib/fs/memory.ts` · `lib/fs/node.ts` · `lib/fs/memory.test.ts` · `lib/fs/boundary.test.ts` · `lib/resolve/glob.ts` · `lib/resolve/glob.test.ts` · `lib/resolve/budget.ts` · `lib/resolve/resolve.ts` · `lib/resolve/resolve.test.ts` · `lib/samples.ts` · `lib/discover/scan.ts` · `app/page.tsx` · `components/*.tsx` · `vitest.setup.ts` |
| **09** — Parallel agents | `lib/vendors/profile.ts` · `lib/vendors/index.ts` · `lib/vendors/vendors.test.ts` · `lib/parse/imports.ts` · `lib/parse/hooks.ts` · `lib/parse/mcp.ts` · `lib/parse/skills.ts` · `lib/lint/index.ts` · `lib/lint/lint.test.ts` · `docs/VENDORS.md` |
| **10** — Review and ship | `.cursor/BUGBOT.md` · `README.md` · `LICENSE` · `.github/workflows/ci.yml` · `docs/AUDIT.md` · `docs/SECURITY-NOTES.md` · `docs/LAB-MAP.md` · `scripts/verify-lab-map.mjs` |

## Honest notes

**Module 08 ships the UI over Cursor only.** It needs `lib/resolve/`, which
module 09's vendor profiles do not yet exist to feed. That is deliberate: 08
gets a working tool over one agent, 09 makes it four behind the same UI. A reader
who tries to build all four in module 08 will have a bad time.

**Module 09's fan-out is per vendor, not per parser.** Claude Code, Codex and
Antigravity are genuinely independent, each substantial, and share exactly one
type. Three small parsers would have been a weaker lesson in parallelism.

**The reference repo is ahead of a first pass through the lab.** A reader
finishing module 10 will have something equivalent in shape, not identical in
detail — this repo has had the benefit of the corrections in the lab's
`CORRECTIONS.md`. Where they differ, the repo is the more finished version.
