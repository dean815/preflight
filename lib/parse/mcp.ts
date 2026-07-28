import type { McpServerRef } from '../types';

/**
 * MCP configuration, parsed shallowly: server ids and transport, nothing else.
 *
 * Deliberately does not read `env`, `args` or headers. Those routinely carry
 * tokens, and a tool that renders your repository's config in a browser should
 * not be in the business of surfacing them — not even locally.
 */

export interface ParsedMcp {
  servers: McpServerRef[];
  malformed: boolean;
}

export function parseMcpJson(contents: string): ParsedMcp {
  let root: unknown;
  try {
    root = JSON.parse(contents);
  } catch {
    return { servers: [], malformed: true };
  }

  if (root === null || typeof root !== 'object') return { servers: [], malformed: false };
  const servers = (root as Record<string, unknown>).mcpServers;
  if (servers === null || typeof servers !== 'object') return { servers: [], malformed: false };

  return {
    servers: Object.entries(servers as Record<string, unknown>).map(([id, value]) => {
      const cfg = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
      const transport: McpServerRef['transport'] =
        typeof cfg.command === 'string'
          ? 'stdio'
          : typeof cfg.url === 'string' || typeof cfg.serverUrl === 'string'
            ? 'http'
            : 'unknown';
      return { id, transport };
    }),
    malformed: false,
  };
}

/**
 * Codex keeps MCP servers in TOML under `[mcp_servers.<id>]`.
 *
 * A section-header scan rather than a TOML parser: v1 only needs the ids, and
 * pulling in a TOML dependency to learn nothing more would be a poor trade.
 * Anything beyond the ids is reported as not parsed.
 */
export function parseMcpToml(contents: string): ParsedMcp {
  const servers: McpServerRef[] = [];
  const seen = new Set<string>();

  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*\[\s*mcp_servers\s*\.\s*([A-Za-z0-9._-]+)\s*\]\s*$/.exec(line);
    const id = match?.[1];
    if (id && !seen.has(id)) {
      seen.add(id);
      servers.push({ id, transport: 'unknown' });
    }
  }

  return { servers, malformed: false };
}
