import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const reg = JSON.parse(await readFile(new URL('../../docs/release/b265-locked-control-registry.json', import.meta.url), 'utf8'));
const { ROOM_TOOLKITS, toolBody } = await import('../lib/staarwardd/room-tools.ts');
const { ROOM_CONTROL_REGISTRY } = await import('../lib/staarwardd/room-controls.ts');
const { ROOM_CONTROLS } = await import('../scene-src/room-controls.js');

test('registry is read from the locked masters and every rectangle sits inside its picture', () => {
  assert.match(reg.source, /locked/); assert.equal(reg.controls.length, reg.counts.controls);
  assert.equal(new Set(reg.controls.map(c => c.id)).size, reg.controls.length);
  for (const c of reg.controls) { const [x0, y0, x1, y1] = c.rect; assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 1672 && y1 <= 941 && x0 < x1 && y0 < y1, c.id); }
});

test('every tool-backed control names a tool the app has, and every provider-needing control says what is missing', () => {
  for (const c of reg.controls) {
    if (c.status === 'tool') assert.ok(ROOM_TOOLKITS[c.world]?.tools.some(t => t.id === c.tool), `${c.id} -> ${c.world}.${c.tool}`);
    if (c.status === 'provider_required') assert.ok(c.needs && c.needs.length > 20, c.id);
    assert.ok(ROOM_CONTROL_REGISTRY[c.id], c.id);
  }
});

test('the scene gets exactly the registry controls, as control: actions', () => {
  const total = Object.values(ROOM_CONTROLS).reduce((n, a) => n + a.length, 0); assert.equal(total, reg.controls.length);
  for (const list of Object.values(ROOM_CONTROLS)) for (const row of list) assert.match(row[6], /^control:/);
});

test('the 66 new tools are all reachable from a painted control or the room tool list', () => {
  const bound = new Set(reg.controls.filter(c => c.tool).map(c => `${c.world}.${c.tool}`));
  const typed = Object.entries(ROOM_TOOLKITS).flatMap(([w, k]) => k.tools.filter(t => t.typed).map(t => `${w}.${t.id}`));
  assert.equal(typed.length, 66);
  const unbound = typed.filter(x => !bound.has(x)); assert.ok(unbound.length <= 30, unbound.join(','));
});

test('typed bodies convert numbers, lists, flags, maps and bit rows', () => {
  const tool = (w, id) => ROOM_TOOLKITS[w].tools.find(t => t.id === id);
  assert.deepEqual(toolBody(tool('staarverse', 'match_setup'), { players: 'Ann | 5\nBo | 3', teams: '2' }), { players: [{ name: 'Ann', rating: 5 }, { name: 'Bo', rating: 3 }], teams: 2 });
  assert.deepEqual(toolBody(tool('staarsonic', 'beat_grid'), { bpm: '120', steps: '16', pattern: 'kick | 1000100010001000' }).pattern, { kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] });
  assert.equal(toolBody(tool('relationships', 'relationship_reflect'), { topic: 'trust', situation: 'x', unsafe: 'yes' }).unsafe, true);
  assert.deepEqual(toolBody(tool('creativity', 'world_bible'), { name: 'W', sections: 'geography | floating city' }).sections, { geography: 'floating city' });
  assert.equal(toolBody(tool('creativity', 'edit_timecode'), { fps: '24', clips: 'A | 00:00:01:00 | 00:00:02:00' }).fps, 24);
  assert.equal('budget' in toolBody(tool('events', 'ticket_budget'), { event: 'e', tickets: '2', face_price: '10' }), false);
});
