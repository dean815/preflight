import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),

  // ── lib/ import boundary ──────────────────────────────────────────────────
  // lib/ is a pure library: strings in, plain data out. Keeping the filesystem,
  // React and Next out of it is what lets the same code run in the browser, in
  // tests, and in a CLI without a fork.
  //
  // lib/fs/node.ts is the one exception and carries an inline disable, so the
  // exception is visible where it is taken rather than buried in this config.
  // lib/fs/boundary.test.ts enforces the same rule at runtime, in case this
  // block is ever edited away.
  {
    files: ["lib/**/*.ts"],
    ignores: ["lib/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "fs", message: "lib/ must not touch the filesystem. Use the FileReader port in lib/fs/reader.ts." },
            { name: "node:fs", message: "lib/ must not touch the filesystem. Use the FileReader port in lib/fs/reader.ts." },
            { name: "node:fs/promises", message: "lib/ must not touch the filesystem. Use the FileReader port in lib/fs/reader.ts." },
            { name: "path", message: "lib/ must stay browser-safe. Use the path helpers in lib/fs/reader.ts." },
            { name: "node:path", message: "lib/ must stay browser-safe. Use the path helpers in lib/fs/reader.ts." },
            { name: "react", message: "lib/ is presentation-free. Keep React in app/ and components/." },
          ],
          patterns: [
            { group: ["next", "next/*"], message: "lib/ is framework-free so a CLI can reuse it." },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
