#!/usr/bin/env node
// SIE 2.0 H08: portal matrix for the ten worlds, built only from repo evidence. Unknown is recorded as "unknown", never as pass.
// Usage: node scripts/sie-portal-matrix.mjs [--write]   (exit 1 on any hash drift)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fe = (p) => path.join(root, 'frontend', p);
const worlds = readFileSync(fe('lib/staarwardd/room-art.ts'), 'utf8').match(/EXACT_ROOM_WORLDS = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
const js = readFileSync(fe('scene-src/worlds.js'), 'utf8');
const sha = Object.fromEntries([...js.slice(js.indexOf('const ROOM_ART_SHA={'), js.indexOf('};', js.indexOf('const ROOM_ART_SHA={'))).matchAll(/'?([a-z-]+)'?:'([0-9a-f]{64})'/g)].map((m) => [m[1], m[2]]));
const relief = JSON.parse(readFileSync(fe('scene-src/room-relief.json'), 'utf8')).rooms;
const placement = js.match(/const ROOM_VISUAL_PLACEMENT=\{([^;]+)\};/)?.[1] ?? '';
const file = { diggitstaar: path.join(root, 'diggitsaar-studio.jpeg'), relationships: fe('assets/images/staarwardd/locked/love.png') };
const masterPath = (w) => file[w] ?? fe(`assets/images/staarwardd/locked/${w}.png`);
const rows = worlds.map((w) => {
  const mp = masterPath(w);
  const have = existsSync(mp);
  const actual = have ? createHash('sha256').update(readFileSync(mp)).digest('hex') : null;
  const pinned = sha[w] ?? null;
  return {
    world: w,
    pinned_sha: pinned ? pinned.slice(0, 12) : null,
    master_file: have ? path.relative(root, mp) : null,
    hash: !pinned ? 'unknown' : !have ? 'unknown' : actual === pinned ? 'match' : 'DRIFT',
    relief: relief[w] ? 'present' : 'absent',
    tripo_piece: new RegExp(`['"]?${w}['"]?:\\[`).test(placement) ? 'placed' : 'none',
    exact_config: new RegExp(`\\b${w}:\\{grid:`).test(js) ? 'present' : 'absent',
    device_verified: 'unknown',
  };
});
const out = { generated_from: 'repo evidence only', device_verified_note: 'No portal is verified on a physical iPhone; that stays the founder gate.', rows };
if (process.argv.includes('--write')) writeFileSync(path.join(root, 'docs/sie/portal-matrix.json'), JSON.stringify(out, null, 1) + '\n');
console.table(rows);
const drift = rows.filter((r) => r.hash === 'DRIFT');
if (drift.length) { console.error('HASH DRIFT:', drift.map((r) => r.world).join(', ')); process.exit(1); }
