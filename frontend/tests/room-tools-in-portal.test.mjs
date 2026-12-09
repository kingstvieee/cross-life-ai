import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { roomTools } from '../src/room-tools.ts';
import { workControls } from '../scene-src/work-controls.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const WORLDS = ['home', 'work', 'creativity', 'wellbeing', 'relationships', 'events', 'style', 'staarverse', 'staarsonic', 'diggitstaar'];
const ctx = { choices: ['One', 'Two', 'Three'], variant: 'realm', signedIn: true, relationshipNotes: true, web: false };

test('every portal lists its conversation tools and connection setup', () => {
  for (const world of WORLDS.filter(id => id !== 'work')) {
    const actions = roomTools(world, ctx).map(tool => tool.action);
    for (const action of ['conversation:0', 'conversation:1', 'conversation:2', 'connections'])
      assert.ok(actions.includes(action), `${world} is missing ${action}`);
    assert.equal(new Set(actions).size, actions.length, `${world} lists a tool twice`);
  }
  assert.deepEqual(roomTools('work', ctx).map(tool => tool.action), workControls.map(control => control.action));
  assert.deepEqual(roomTools('hub', ctx), []);
});

test('tools that used to live only on the flat artwork screen stay reachable in 3D', () => {
  const has = (world, action, context = ctx) => roomTools(world, context).some(tool => tool.action === action);
  assert.ok(has('home', 'checkins') && has('home', 'home:safety'));
  assert.ok(has('wellbeing', 'checkins') && has('wellbeing', 'wellbeing:petcare'));
  assert.ok(has('events', 'events:discovery'));
  assert.ok(has('diggitstaar', 'diggitstaar:campaign'));
  assert.ok(has('relationships', 'relationships:notes'));
  assert.ok(!has('relationships', 'relationships:notes', { ...ctx, variant: 'singles' }));
  assert.ok(has('staarsonic', 'staarsonic:track-sheet'));
  assert.ok(!has('staarsonic', 'staarsonic:track-sheet', { ...ctx, signedIn: false }));
  assert.ok(!has('style', 'style:swap'));
  assert.ok(has('style', 'style:swap', { ...ctx, web: true }));
});

test('the room screen opens the locked 3D room for every portal and handles every tool', async () => {
  const env = await read('../app/environment.tsx');
  assert.match(env, /process\.env\.EXPO_PUBLIC_BUILD127_LOCKED_REVIEW === '1'/);
  assert.match(env, /const showScene = debugScene \|\| signedWork \|\| \(!exactRoom && \(lockedInterior \|\| build127Room\)\);/);
  assert.match(env, /accessibilityLabel=\{'Room tools'\}/);
  assert.match(env, /hasExactRoom\(world,/);
  for (const action of ['home:safety', 'diggitstaar:campaign', 'wellbeing:petcare', 'events:discovery',
    'relationships:notes', 'staarsonic:track-sheet', 'style:swap']) {
    assert.ok(env.includes(`value === '${action}'`), `environment.tsx does not handle ${action}`);
  }
  for (const generic of ["value === 'checkins'", "value === 'connections'", "value.startsWith('conversation:')", 'workDestination(value'])
    assert.ok(env.includes(generic), `environment.tsx does not handle ${generic}`);
});

test('a locked Build 127 room that cannot load never shows placeholder blockouts', async () => {
  const worlds = await read('../scene-src/worlds.js');
  assert.match(worlds, /else if \(build127World\) report\('unavailable'/);
});
