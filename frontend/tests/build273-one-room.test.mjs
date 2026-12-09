import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const scene = await readFile(new URL('../scene-src/worlds.js', import.meta.url), 'utf8');
const room = scene.slice(scene.indexOf('function exactRoom('), scene.indexOf('function exactRoomGuardianSpot('));

test('B273 the walls carry the picture: its accent colour in a cove light, panel seams, no copied art', () => {
  // the accent is the picture's most vivid bright colour, measured from the soft 96 x 54 copy (colour only)
  assert.match(room, /w=sv\*sv\*mx\*\(mx>\.45\?1:0\)/);
  assert.match(room, /for\(const m of mats\)m\.uniforms\.accent\.value\.set\(\.\.\.accent\);/);
  assert.match(room, /accent\*\(exp\(-abs\(vWorld\.y\)\*5\.\)\*\.55\+exp\(-abs\(roomBox\.w-vWorld\.y\)\*4\.\)\*\.4\)/);
  assert.match(room, /seam=smoothstep\(0\.,\.008,f\)\*smoothstep\(1\.,\.992,f\)/);
  // a sky deck's distant ground is toned, never lit by the cove (it once blew out to white)
  assert.match(room, /'else if\(N\.y>\.7\)room=tone\*\.5;'/);
});

test('B273 the room is lit by its own picture from the start, Guardian or not', () => {
  assert.match(room, /probeReady\.then\(probe=>\{/);
  assert.match(room, /hemi\.color\.copy\(tint\(probe\.top,1,\.66\)\);hemi\.groundColor\.copy\(tint\(probe\.bottom,1,\.46\)\);/);
  assert.match(room, /scene\.environment=target\.texture;scene\.environmentIntensity=1\.1;/);
});

test('B273 every Tripo piece stands life-size on the floor beside the picture, facing the visitor, never in the opening view', () => {
  const place = scene.match(/const ROOM_VISUAL_PLACEMENT=(\{.*\});/)[1];
  const rooms = Function('return ' + place)();
  const total = Object.values(rooms).reduce((n, list) => n + list.length, 0);
  assert.equal(total, 11);
  for (const [key, list] of Object.entries(rooms)) for (const p of list) {
    assert.ok(p.height >= 1.5 && p.height <= 3.6, key + ' height');
    assert.ok(Math.abs(p.az) >= 70 && Math.abs(p.az) <= 90, key + ' stands beside the picture, not in it');
    assert.ok(p.dist >= 4 && p.dist <= 9, key + ' distance');
  }
  assert.match(room, /const faceYaw=\(\)=>Math\.atan2\(EYE\.x-px,EYE\.z-pz\);/);
  assert.match(room, /while\(!clear\(\)&&moved<80\)/); // still slid clear of the approved opening view
  assert.match(room, /clearOfPicture:clear\(\)/);
  // grounded: a soft contact shadow that the floor's mirror does not reflect
  assert.match(room, /sh\.name='staar-room-visual-shadow';sh\.userData\.staarBackdrop=true;/);
});
