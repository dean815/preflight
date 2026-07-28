# Dependency audit state

`npm audit` reports **12 high** on a freshly generated Next.js 16.2.12 app.
Recorded here so it is a known, triaged state rather than a surprise.

Last checked: 2026-07-28, `next@16.2.12` (latest release at the time).

## Triage

| package | reaches production? | via |
| --- | --- | --- |
| `sharp` | **yes**, if `next/image` optimisation is used | inherited libvips CVEs (CVE-2026-33327/33328/35590/35591) |
| `postcss` | build-time only | XSS via unescaped `</style>`; path traversal via `sourceMappingURL` |
| `eslint`, `eslint-config-next`, `eslint-plugin-*`, `minimatch`, `brace-expansion`, `@eslint/*` | no — dev dependencies | `brace-expansion` DoS via unbounded expansion |

Nine of the twelve are the ESLint toolchain hanging off a single
`brace-expansion` advisory. They do not ship.

## Why nothing is pinned or overridden

- `npm audit fix` resolves none of them: every one is a transitive dependency
  pinned by `next@16.2.12`.
- `16.2.12` is the latest published release, so there is no upgrade available.
- `npm audit fix --force` would downgrade Next, which is a worse outcome than
  the advisories.

Adding `overrides` to force-bump `sharp` or `postcss` under Next is possible but
unsupported by Next and risks subtle build breakage. Not worth it for a v1 that
does not yet serve images.

## Actual mitigation

`sharp` is the only production-reachable item, and it is only reachable through
Next's image optimisation. Preflight has no user-supplied images — it renders
text and config. Two concrete steps:

1. Do not add `next/image` with remote or user-supplied sources.
2. Re-run `npm audit` when Next publishes a release past 16.2.12 and drop this
   note if it clears.

## Re-check

```bash
npm audit --json | jq '.metadata.vulnerabilities'
npm view next version   # compare against package.json
```
