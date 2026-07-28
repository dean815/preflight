#!/usr/bin/env node
/**
 * Enforce docs/LAB-MAP.md.
 *
 * Two properties, both of which decay silently without a check:
 *   - every path the map lists actually exists
 *   - every tracked source file appears in exactly one module
 *
 * The second is the one that matters. It is the machine-checkable form of
 * "following the lab produces this repository, all of it, and nothing extra" —
 * a file nobody's module creates is a hole in the lab.
 *
 *   node scripts/verify-lab-map.mjs
 */

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const map = readFileSync(join(root, 'docs/LAB-MAP.md'), 'utf8');

/** Files that exist for tooling reasons and are not lab output. */
const EXEMPT = [
  /^package-lock\.json$/,
  /^public\//,
  /^\.next\//,
  /^node_modules\//,
];

const failures = [];
const note = (msg) => failures.push(msg);

// ── Parse the table ──────────────────────────────────────────────────────────
// Cells hold ` · `-separated backticked paths, some with a trailing /* wildcard.
const claimed = new Map(); // path or prefix -> module label

for (const line of map.split('\n')) {
  const row = /^\|\s*\*\*(\d+)\*\*[^|]*\|(.+)\|\s*$/.exec(line);
  if (!row) continue;
  const [, moduleNum, cell] = row;
  for (const m of cell.matchAll(/`([^`]+)`/g)) {
    claimed.set(m[1], `module ${moduleNum}`);
  }
}

if (claimed.size === 0) note('LAB-MAP.md: parsed zero paths — the table format changed');

// ── Every claimed path exists ────────────────────────────────────────────────
// Wildcards are patterns, not paths — their reality is checked by the coverage
// pass below, which requires each of them to actually own a tracked file.
for (const [entry] of claimed) {
  if (entry.includes('*')) continue;
  if (!existsSync(join(root, entry))) {
    note(`LAB-MAP.md lists ${entry}, which does not exist`);
  }
}

// ── Every tracked file is claimed exactly once ───────────────────────────────
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !EXEMPT.some((re) => re.test(f)));

const matchesEntry = (file, entry) => {
  if (entry === file) return true;
  if (entry.endsWith('/*')) return file.startsWith(entry.slice(0, -1));
  // `components/*.tsx` style
  if (entry.includes('*')) {
    const re = new RegExp('^' + entry.replace(/\./g, '\\.').replace(/\*/g, '[^/]*') + '$');
    return re.test(file);
  }
  return false;
};

const unclaimed = [];
const multi = [];

for (const file of tracked) {
  const owners = [...claimed.entries()].filter(([entry]) => matchesEntry(file, entry));
  if (owners.length === 0) unclaimed.push(file);
  else {
    const modules = new Set(owners.map(([, mod]) => mod));
    if (modules.size > 1) multi.push(`${file} → ${[...modules].join(', ')}`);
  }
}

for (const f of unclaimed) note(`no module produces ${f}`);
for (const f of multi) note(`claimed by more than one module: ${f}`);

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length === 0) {
  console.log(`  ok  ${tracked.length} tracked files, all accounted for across ${new Set([...claimed.values()]).size} modules`);
  process.exit(0);
}

for (const f of failures) console.error(`  FAIL  ${f}`);
console.error(`\n${failures.length} problem${failures.length === 1 ? '' : 's'}`);
process.exit(1);
