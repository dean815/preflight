/**
 * Canned repositories.
 *
 * Used by the UI's one-click buttons *and* by the golden tests, deliberately: a
 * demo that looks right and a test that passes cannot drift apart if they read
 * the same fixture. Nobody types a config into a demo, so the samples have to
 * carry the product's argument on their own.
 */

export interface Sample {
  id: string;
  label: string;
  /** One line, shown under the button. Says what you will see. */
  blurb: string;
  files: Record<string, string>;
}

const CLEAN: Sample = {
  id: 'clean',
  label: 'A tidy Cursor repo',
  blurb: 'Everything resolves. The control case.',
  files: {
    'AGENTS.md': `# Acme web

Next.js app. \`npm run dev\` to start, \`npm test\` for the suite.

- Prefer named exports.
- Keep components under 200 lines.
`,
    '.cursor/rules/house.mdc': `---
alwaysApply: true
---

- Include the copyright header on new files.
- Never edit anything under dist/.
`,
    '.cursor/rules/components.mdc': `---
globs: components/**/*.tsx
alwaysApply: false
---

- One component per file.
- Props interfaces are exported.
`,
    'components/Button.tsx': 'export function Button() { return null; }\n',
    'components/Card.tsx': 'export function Card() { return null; }\n',
    'lib/util.ts': 'export const noop = () => {};\n',
  },
};

const NESTED: Sample = {
  id: 'nested',
  label: 'Nested instructions',
  blurb: 'Three AGENTS.md files. Which one wins where?',
  files: {
    'AGENTS.md': `# Monorepo root

Conventions that apply everywhere.
`,
    'frontend/AGENTS.md': `# Frontend

React 19, Tailwind. No class components.
`,
    'frontend/components/AGENTS.md': `# Components

Every component gets a story and a test.
`,
    '.cursor/rules/frontend.mdc': `---
globs: frontend/**/*.tsx
alwaysApply: false
---

- Server components by default; add "use client" only when you need it.
`,
    'frontend/components/Nav.tsx': 'export function Nav() { return null; }\n',
    'frontend/page.tsx': 'export default function Page() { return null; }\n',
    'backend/server.ts': 'export const port = 3000;\n',
  },
};

/**
 * The demo. Four independent silent failures in one repository, none of which
 * any agent reports:
 *
 *   1. a .md file in .cursor/rules/ — ignored outright
 *   2. a glob pointing at src/services/, which does not exist
 *   3. four documents concatenated into one rule, with skill frontmatter
 *   4. a rule with frontmatter but no activation condition
 */
const BROKEN: Sample = {
  id: 'broken',
  label: 'The broken one',
  blurb: 'Four silent failures. Nothing warns you about any of them.',
  files: {
    'AGENTS.md': `# Acme API

Go service. \`make run\`, \`make test\`.
`,
    // 1. Wrong extension — looks completely fine, never loads.
    '.cursor/rules/security.md': `---
alwaysApply: true
---

- Never log credentials.
- All endpoints require auth.
`,
    // 2. Dead glob — src/services/ does not exist in this repo.
    '.cursor/rules/services.mdc': `---
globs: src/services/**/*.ts
alwaysApply: false
---

- One service per file.
- Validate inputs at the boundary.
`,
    // 3. Concatenated skills wearing a rule's clothes.
    '.cursor/rules/vendor-docs.mdc': `---
name: api
description: >
  API reference for the payments vendor.
---

Endpoints, auth, and rate limits.

---
name: webhooks
description: Webhook payload reference.
---

Signature verification and retry semantics.

---
name: sandbox
description: Sandbox environment setup.
---

Test cards and how to reset state.
`,
    // 4. Frontmatter, but nothing that makes it activate.
    '.cursor/rules/release.mdc': `---
alwaysApply: false
---

- Tag the release before publishing.
`,
    'cmd/server/main.go': 'package main\n',
    'internal/auth/auth.go': 'package auth\n',
  },
};

export const SAMPLES: readonly Sample[] = [CLEAN, NESTED, BROKEN];

export const DEFAULT_SAMPLE = BROKEN;

/** The separator used by the paste box to express a multi-file repository. */
export const FILE_SEPARATOR = '=====';

export function samplesToText(files: Record<string, string>): string {
  return Object.entries(files)
    .map(([path, contents]) => `${FILE_SEPARATOR} ${path} ${FILE_SEPARATOR}\n${contents}`)
    .join('\n');
}

/**
 * Parse the paste box back into a virtual repository.
 *
 * A single blob cannot express nested AGENTS.md, which is half of what the tool
 * has to reason about — hence the separator rather than one textarea per file.
 */
export function textToFiles(text: string): Record<string, string> {
  const files: Record<string, string> = {};
  const pattern = new RegExp(`^${FILE_SEPARATOR}\\s*(.+?)\\s*${FILE_SEPARATOR}\\s*$`);

  let current: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (current !== null) files[current] = buffer.join('\n');
    buffer = [];
  };

  for (const line of text.split(/\r?\n/)) {
    const header = pattern.exec(line);
    if (header) {
      flush();
      current = header[1]!.trim();
    } else if (current !== null) {
      buffer.push(line);
    }
  }
  flush();

  return files;
}
