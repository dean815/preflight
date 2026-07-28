import { parseFrontmatterYaml, splitFrontmatter } from './frontmatter';

/**
 * SKILL.md, parsed shallowly.
 *
 * SKILL.md is the one format genuinely common to all four vendors, so it gets a
 * single parser. Only the fields that decide whether a skill loads at all are
 * read: the name (Cursor requires it to match the folder), the description (the
 * model selects on it), and whether it can be invoked by the model.
 */

export interface ParsedSkill {
  name?: string;
  description?: string;
  /** False when frontmatter opts out of automatic invocation. */
  modelInvocable: boolean;
  /** Frontmatter keys present but not in the documented schema. */
  unknownKeys: string[];
}

const KNOWN = new Set([
  'name',
  'description',
  'paths',
  'disable-model-invocation',
  'metadata',
  'when_to_use',
  'allowed-tools',
  'user-invocable',
]);

export function parseSkill(contents: string): ParsedSkill {
  const split = splitFrontmatter(contents);
  if (split.kind === 'missing') return { modelInvocable: true, unknownKeys: [] };

  const yaml = parseFrontmatterYaml(split.yaml);
  if (yaml.kind !== 'ok') return { modelInvocable: true, unknownKeys: [] };

  const fm = yaml.value;
  return {
    ...(typeof fm.name === 'string' ? { name: fm.name } : {}),
    ...(typeof fm.description === 'string' ? { description: fm.description } : {}),
    modelInvocable: fm['disable-model-invocation'] !== true,
    unknownKeys: Object.keys(fm).filter((k) => !KNOWN.has(k)),
  };
}

/** `.cursor/skills/foo/SKILL.md` → `foo`. */
export function skillFolderName(path: string): string | null {
  const parts = path.split('/');
  return parts.length >= 2 ? (parts[parts.length - 2] ?? null) : null;
}
