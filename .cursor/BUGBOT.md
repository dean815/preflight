# Review guidance

- `lib/parse/` and `lib/resolve/` must stay free of `fs`, React and Next
  imports. Flag any that appear.
- Flag parsers that throw instead of returning a diagnostic.
- Flag new config formats added without a fixture and a malformed-input test.
- Token estimates must go through the counter interface in `lib/tokens.ts`,
  never inline math.
- Flag any code path that reports an agent-requested rule as definitely
  loaded — it is non-deterministic by definition.
- Glob matching is the correctness core. Scrutinise it: `**/` vs `**`, leading
  `./`, comma-separated pattern lists, and patterns that match zero files.
