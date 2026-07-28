import { describe, expect, it } from 'vitest';
import { MemoryReader } from '../fs/memory';
import { scanRepo } from '../discover/scan';
import type { Vendor } from '../types';
import { scriptPathFrom } from '../parse/hooks';

const scan = (files: Record<string, string>, vendor: Vendor = 'cursor') =>
  scanRepo(new MemoryReader(files), vendor);

const codes = (r: { diagnostics: { code: string }[] }) => r.diagnostics.map((d) => d.code);
const messageFor = (r: { diagnostics: { code: string; message: string }[] }, code: string) =>
  r.diagnostics.find((d) => d.code === code)?.message ?? '';

describe('hook-cwd-assumption — the finding this tool was built for', () => {
  /**
   * A faithful reconstruction of the defect in docs/AUDIT.md §1: a session hook
   * that resolves its state file from process.cwd() while the correct workspace
   * root sits unused in its own documented input.
   *
   * The hook exits 0 and returns well-formed JSON, so nothing fails and no
   * fail-open safeguard engages. It just injects wrong context, every session.
   */
  const REAL_BUG = {
    '.cursor/hooks.json': JSON.stringify(
      {
        version: 1,
        hooks: {
          sessionStart: [{ type: 'command', command: 'node .cursor/hooks/session-start.js' }],
        },
      },
      null,
      2,
    ),
    '.cursor/hooks/session-start.js': `#!/usr/bin/env node
// Input schema (sessionStart):
//   { session_id, hook_event_name, cursor_version,
//     workspace_roots, user_email, transcript_path }
'use strict';
const fs = require('fs');
const path = require('path');

process.stdin.on('end', () => {
  const statePath = path.join(process.cwd(), '.planning', 'STATE.md');
  const present = fs.existsSync(statePath);
  process.stdout.write(JSON.stringify({ additional_context: present ? 'found' : 'none' }));
});
`,
    'AGENTS.md': '# Project\n',
  };

  it('catches it', async () => {
    const result = await scan(REAL_BUG);
    expect(codes(result)).toContain('hook-cwd-assumption');
  });

  it('names the file and says the workspace root was already available', async () => {
    // The script mentions workspace_roots in its own header, so this is a
    // one-line fix rather than a design problem. Saying so changes what the
    // reader does next.
    const message = messageFor(await scan(REAL_BUG), 'hook-cwd-assumption');
    expect(message).toContain('.cursor/hooks/session-start.js');
    expect(message).toContain('already receives the workspace root');
  });

  it('stays quiet on a hook that resolves from the payload', async () => {
    const fixed = {
      ...REAL_BUG,
      '.cursor/hooks/session-start.js': `const root = input.workspace_roots[0];
const statePath = root + '/.planning/STATE.md';
`,
    };
    expect(codes(await scan(fixed))).not.toContain('hook-cwd-assumption');
  });

  it('does not fire on a script that merely mentions cwd in prose', async () => {
    const benign = {
      ...REAL_BUG,
      '.cursor/hooks/session-start.js': '// note: do not use process.cwd() here\nrun();\n',
    };
    expect(codes(await scan(benign))).not.toContain('hook-cwd-assumption');
  });
});

describe('hook configuration', () => {
  it('flags a security hook that fails open', async () => {
    const result = await scan({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: './guard.sh', matcher: 'rm\\s+-rf' }] },
      }),
      'guard.sh': '#!/bin/sh\nexit 0\n',
    });
    expect(codes(result)).toContain('hook-no-failclosed');
  });

  it('accepts one that sets failClosed', async () => {
    const result = await scan({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: './guard.sh', failClosed: true }] },
      }),
      'guard.sh': '#!/bin/sh\nexit 0\n',
    });
    expect(codes(result)).not.toContain('hook-no-failclosed');
  });

  it('flags a hook pointing at a script that is not there', async () => {
    const result = await scan({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { afterFileEdit: [{ command: './hooks/format.sh' }] },
      }),
    });
    expect(codes(result)).toContain('hook-script-missing');
  });

  it('extracts the script from a quoted interpreter invocation', () => {
    expect(scriptPathFrom('"node" ".cursor/hooks/a.js"')).toBe('.cursor/hooks/a.js');
    expect(scriptPathFrom('node ./hooks/b.mjs')).toBe('hooks/b.mjs');
    // Absolute paths live outside the repository, so we cannot judge them.
    expect(scriptPathFrom('"/usr/local/bin/node" "/Users/x/.cursor/hooks/c.js"')).toBeNull();
  });
});

describe('mcp-surface-gap', () => {
  const repo = {
    'AGENTS.md': '# p\n',
    '.mcp.json': JSON.stringify({ mcpServers: { linear: { command: 'linear-mcp' }, gh: { url: 'https://x' } } }),
  };

  it('reports servers configured for one agent and not another', async () => {
    const result = await scan(repo, 'cursor');
    expect(codes(result)).toContain('mcp-surface-gap');
    expect(messageFor(result, 'mcp-surface-gap')).toContain('2 MCP servers');
  });

  it('stays quiet for the agent that has them', async () => {
    const result = await scan(repo, 'claude-code');
    expect(codes(result)).not.toContain('mcp-surface-gap');
  });

  it('stays quiet when nobody has any', async () => {
    expect(codes(await scan({ 'AGENTS.md': '# p\n' }, 'cursor'))).not.toContain('mcp-surface-gap');
  });
});

describe('skill-name-folder-mismatch', () => {
  it('catches a name that disagrees with its directory', async () => {
    const result = await scan({
      '.cursor/skills/deploy/SKILL.md': '---\nname: deployment\ndescription: Ship it.\n---\n',
    });
    expect(codes(result)).toContain('skill-name-folder-mismatch');
  });

  it('accepts a matching pair', async () => {
    const result = await scan({
      '.cursor/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Ship it.\n---\n',
    });
    expect(codes(result)).not.toContain('skill-name-folder-mismatch');
  });
});

describe('import-depth-exceeded', () => {
  it('reports a chain past the vendor hop limit', async () => {
    const result = await scan(
      {
        'CLAUDE.md': '@a.md',
        'a.md': '@b.md',
        'b.md': '@c.md',
        'c.md': '@d.md',
        'd.md': '@e.md',
        'e.md': 'the end',
      },
      'claude-code',
    );
    expect(codes(result)).toContain('import-depth-exceeded');
  });

  it('accepts a chain within the limit', async () => {
    const result = await scan(
      { 'CLAUDE.md': '@a.md', 'a.md': '@b.md', 'b.md': 'done' },
      'claude-code',
    );
    expect(codes(result)).not.toContain('import-depth-exceeded');
  });
});
