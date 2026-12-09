import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createWorldPhysicsProbe} from '../scene-src/world-physics-qa.js';

const scene = await readFile(new URL('../scene-src/worlds.js', import.meta.url), 'utf8');
const sha = 'a'.repeat(64);

test('B256 world QA probe records where the walking capsule was and how the file was placed', () => {
  const p = createWorldPhysicsProbe({worldKey: 'work-command', modelSha256: sha});
  p.placement({scale: .83, position: [0, .37, .23], rotationX: -Math.PI / 2, spawnPoint: {x: 0, y: .37, z: 5.6}});
  p.movement({distance: .1, blocked: false, running: false, position: {x: 0, y: .37, z: 5.5}});
  p.movement({distance: 0, blocked: true, running: false, position: {x: 0, y: .37, z: 5.5}});
  p.movement({distance: .1, blocked: false, running: false}); // no position: counted, not trailed
  const s = p.snapshot();
  assert.equal(s.steps, 3);
  assert.deepEqual(s.transform, {scale: .83, position: [0, .37, .23], rotationX: -Math.PI / 2});
  assert.deepEqual(s.spawn, {x: 0, y: .37, z: 5.6});
  assert.deepEqual(s.capsule, {x: 0, y: .37, z: 5.5});
  assert.deepEqual(s.trail, [[0, .37, 5.5, 0], [0, .37, 5.5, 1]]);
  assert.equal(s.decision, 'UNVERIFIED');
  assert.equal(s.realIphoneCertified, false);
  // invalid placement is ignored, never half-written
  const q = createWorldPhysicsProbe({worldKey: 'work-command', modelSha256: sha});
  q.placement({scale: NaN, position: [0, 0, 0], rotationX: 0});
  assert.equal(q.snapshot().transform, null);
});

test('B256 a room Guardian is placed only after the room world file settles (mounted, failed or absent)', () => {
  assert.match(scene, /const worldMounted=new Promise\(resolve=>\{settleWorld=resolve;\}\);/);
  assert.match(scene, /worldMounted\.then\(\(\)=>\{if\(!disposed\)approvedArmoredGuardian\(\);\}\);/); // merged with main's Work review gate
  assert.doesNotMatch(scene, /if\(roomGuardian\)approvedArmoredGuardian\(\);/);
  // every exit of the import settles: no asset, parse failure, bad bounds, walking decided, exception, timeout
  for (const exit of [/if\(world==='hub'\|\|readOnly\)return settleWorld\(\);/, /if\(!asset\?\.glbBase64\)return settleWorld\(\);/,
    /setTimeout\(\(\)=>settleWorld\(\),15000\)/, /requestDraw\(\);settleWorld\(\);/, /\},\(\)=>\{settleWorld\(\);/, /\}catch\{settleWorld\(\);/])
    assert.match(scene, exit);
});

test('B256 the room floor level is measured, not assumed to be 0 (world files sit their floor above the file minimum)', () => {
  assert.match(scene, /const floorLevel = \(\(\) => \{/);
  assert.match(scene, /Math\.abs\(top\.point\.y - floorLevel\) < \.3/);
  assert.match(scene, /hit\.point\.y >= floorLevel \+ 4\.2/);
  assert.doesNotMatch(scene, /Math\.abs\(top\.point\.y\) < \.3/);
  assert.match(scene, /floorLevel:spot\?\.floorLevel\?\?null,bodyRadius:roomGuardianBodyRadius,walkableWorldScale:walkableWorld\?\.scale\?\?null,worldFileMounted:/);
});

test('B256 the room Guardian fits the frame whole and never stands on the walker start', () => {
  assert.match(scene, /if \(headNdc > \.95 \|\| feetNdc < -\.95 \|\| headNdc - feetNdc > 1\.1\) continue;/);
  assert.match(scene, /if \(walkController && Math\.hypot\(x - controls\.target\.x, z - controls\.target\.z\) < 1\.4\) continue;/);
  // placed for the room's overview view, kept when the walking camera takes over
  // B259: the same walk camera, now skipped only for an exact room (keepCamera), which walks from its artwork's own view
  assert.match(scene, /roomOverview=\{camera:camera\.clone\(\),target:controls\.target\.clone\(\)\};\n\s*walkableWorld=\{scale\};\n\s*if\(!keepCamera\)\{[^\n]*\n\s*camera\.position\.set\(current\.x,feet\+3\.4\*scale,current\.z\+6\*scale\);/);
  assert.match(scene, /enableTaggedWalking\(model, ?gltf, ?colliderScene ?= ?model, ?\{keepCamera ?= ?false\} ?= ?\{\}\)/);
  assert.match(scene, /const view = roomOverview\?\.camera \?\? camera, aim = roomOverview\?\.target \?\? controls\.target;/);
  assert.match(scene, /mount\.rotation\.y=Math\.atan2\(spot\.viewPosition\.x-spot\.x,spot\.viewPosition\.z-spot\.z\);/);
});

test('B256 the walker cannot pass through the room Guardian but can always step away from him', () => {
  // B259: the same reach in a mounted world; an exact room (first person) adds a conversational distance
  assert.match(scene, /const reach=roomGuardianBodyRadius\+params\.radius\+\(exactWalk\?EXACT_ROOM_PERSONAL_SPACE_M:0\),/);
  assert.match(scene, /const EXACT_ROOM_PERSONAL_SPACE_M = 1;/);
  assert.match(scene, /return d<reach&&\(!from\|\|d<Math\.hypot\(from\.x-guardianAt\.x,from\.z-guardianAt\.z\)-1e-6\);/);
  assert.match(scene, /collisionPredicate:point=>worldBlocks\(point\)\|\|guardianBlocks\(point,from\)/);
  // the offline route preflight is the world alone: the Guardian is not an authored obstacle
  assert.match(scene, /const collisionPredicate=point=>worldBlocks\(point\);/);
});

test('B256 walking still fails closed, and QA builds say which check refused it', () => {
  const reasons = ['navigation-metadata-invalid', 'no-solid-meshes', 'no-walkable-floor-or-invalid-geometry', 'collision-index-invalid',
    'ground-index-invalid', 'spawn-blocked-or-unsupported', 'route-metadata-invalid', 'route-start-not-at-spawn', 'route-blocked-or-leaves-floor', 'spawn-not-on-floor'];
  for (const r of reasons) assert.match(scene, new RegExp(`return walkUnavailable\\('${r}'\\)`));
  assert.match(scene, /const walkUnavailable=reason=>\{if\(worldQaEnabled\)report\('navigation-unavailable',\{reason\}\);return false;\};/);
  // walkable_candidate still confers no ground authority
  assert.match(scene, /if\(role!=='solid'&&role!=='walkable'\)return;/);
  assert.match(scene, /unavailable\('no-standing-spot-in-room'\)/);
  assert.match(scene, /if \(guardianPresentation \|\| window\.STAAR_GUARDIAN_QA === true\) report\('guardian-unavailable', \{reason\}\);/);
});

test('B256 web CanvasKit binary and CDN fallback match the installed Skia loader (0.41.0)', async () => {
  const index = await readFile(new URL('../index.js', import.meta.url), 'utf8');
  const lock = await readFile(new URL('../yarn.lock', import.meta.url), 'utf8');
  const version = lock.match(/\ncanvaskit-wasm@[^\n]*:\n\s+version "([^"]+)"/)[1];
  assert.equal(version, '0.41.0');
  assert.match(index, new RegExp(`canvaskit-wasm@${version.replace(/\./g, '\\.')}/bin/full/`));
  const wasm = await readFile(new URL('../public/canvaskit.wasm', import.meta.url));
  assert.equal(createHash('sha256').update(wasm).digest('hex'), 'eb68c7a7f602d8cb89915352c4471a2d26edfd72000f78202cb1fe32ce1f9dc4');
  const installed = await readFile(new URL('../node_modules/canvaskit-wasm/bin/full/canvaskit.wasm', import.meta.url)).catch(() => null);
  if (installed) assert.ok(installed.equals(wasm), 'public/canvaskit.wasm must be the installed full build');
});
