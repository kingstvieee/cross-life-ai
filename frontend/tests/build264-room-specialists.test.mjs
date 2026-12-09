import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL(p, import.meta.url), 'utf8');

test('every frontend tool id exists in the backend and builds a body', async () => {
  const { ROOM_TOOLKITS, toolBody } = await import('../lib/staarwardd/room-tools.ts');
  const { execFileSync } = await import('node:child_process');
  const backend = new URL('../../backend/', import.meta.url).pathname;
  const reg = JSON.parse(execFileSync('python3', ['-I', '-c',
    'import sys,json; sys.path.insert(0,sys.argv[1]); from room_specialists import TOOLS; print(json.dumps({w:sorted(t) for w,t in TOOLS.items()}))', backend],
    { encoding: 'utf8', cwd: backend }));
  let count = 0;
  for (const [world, kit] of Object.entries(ROOM_TOOLKITS)) {
    for (const t of kit.tools) { assert.ok((reg[world] || []).includes(t.id), world + '/' + t.id); toolBody(t, {}); count++; }
  }
  assert.equal(count, 87);
});

test('inputs map to the body the backend expects', async () => {
  const { ROOM_TOOLKITS, toolBody } = await import('../lib/staarwardd/room-tools.ts');
  const low = ROOM_TOOLKITS.wellbeing.tools.find(t => t.id === 'low_energy');
  assert.deepEqual(toolBody(low, { spoons: '4', tasks: 'rent | 3 | must\ngym | 4 |' }).tasks, [{ name: 'rent', effort: 3, must: true }, { name: 'gym', effort: 4, must: false }]);
  const q = ROOM_TOOLKITS.relationships.tools.find(t => t.id === 'quality_time');
  assert.deepEqual(toolBody(q, { people: 'Mum | 2026-11-01 | 14' }).people, [{ name: 'Mum', last_contact: '2026-11-01', every_days: 14 }]);
});

test('screen is signed-in only and shows server outcomes, no local fabrication', async () => {
  const route = await read('../app/room-tools.tsx'), panel = await read('../components/staarwardd/room-tool-panel.tsx');
  assert.match(route, /Sign in with your own account/); assert.match(panel, /\/api\/room-specialists\//); assert.match(panel, /setOut\(j\.outcome\)/);
});
