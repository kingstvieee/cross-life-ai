import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group, AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack} from '../scene-src/node_modules/three/build/three.module.js';
import {createGuardianLocomotion} from '../scene-src/guardian-locomotion.js';
import {PRIVATE_B255_WINGED_PREFITTED_SHA256, PRIVATE_WINGED_PREFITTED_SHA256S} from '../scene-src/private-winged-guardian.mjs';
import {assertGuardianModelNotRejected, PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256} from '../scene-src/approved-guardian-asset.mjs';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const JOINTS = ['Pelvis','Spine','Chest','UpperArm_L','UpperArm_R','Forearm_L','Forearm_R','Thigh_L','Thigh_R','Calf_L','Calf_R','Foot_L','Foot_R'];
const CLIPS = ['WALK_IN_PLACE_BODY_QA','RUN_IN_PLACE_BODY_QA','BUILD236_WALK_START_BODY_QA','BUILD236_WALK_STOP_BODY_QA','BUILD236_RUN_START_BODY_QA','BUILD236_RUN_STOP_BODY_QA'];
const fixture = () => {
  const root = new Group(); for (const j of JOINTS) { const n = new Group(); n.name = 'B230_QA_Joint_' + j; root.add(n); }
  const clips = CLIPS.map(name => new AnimationClip(name, .4, JOINTS.map(j => j === 'Pelvis'
    ? new VectorKeyframeTrack('B230_QA_Joint_Pelvis.position', [0, .4], [0, 0, 0, 0, 0, .03])
    : new QuaternionKeyframeTrack('B230_QA_Joint_' + j + '.quaternion', [0, .2, .4], [0, 0, 0, 1, 0, .3, 0, .9539392, 0, 0, 0, 1]))));
  const curve = (fwd, loop) => ({duration: .4, loop, forward: Float64Array.from([0, fwd / 2, fwd]), right: Float64Array.from([0, 0, 0])});
  const rootMotion = new Map(CLIPS.map(n => [n, curve(n.includes('RUN') ? .6 : .3, n.includes('IN_PLACE'))]));
  return {root, clips, rootMotion};
};

test('B255 is pinned for the private prefitted route and can never pass the production importer', () => {
  assert.equal(PRIVATE_B255_WINGED_PREFITTED_SHA256, PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256);
  assert.ok(PRIVATE_WINGED_PREFITTED_SHA256S.includes(PRIVATE_B255_WINGED_PREFITTED_SHA256));
  assert.throws(() => assertGuardianModelNotRejected(PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256), /b255_private_winged_review/);
});

test('B255 stops finish the stride, report the distance still to cover (never short), and settle before idle', () => {
  const {root, clips, rootMotion} = fixture(); let moved = 0;
  const c = createGuardianLocomotion(root, clips, {approvedAsset: true, rootMotion, onRootMotion: (r, f) => { moved += f; }});
  assert.equal(c.stoppingDistance(), 0);
  c.setMode('walk'); for (let i = 0; i < 20; i++) c.update(.02);
  const predicted = c.stoppingDistance(); assert.ok(Number.isFinite(predicted) && predicted > 0, String(predicted));
  const before = moved; c.setMode('idle');
  const phases = new Set(); for (let i = 0; i < 80; i++) { c.update(.02); phases.add(c.snapshot().phase); }
  assert.ok(phases.has('BUILD236_WALK_STOP_BODY_QA') && phases.has('settle'), [...phases].join());
  assert.equal(c.snapshot().phase, 'idle');
  // braking relies on this: never short (he would overrun his space), at most a little long (he stops early)
  const actual = moved - before;
  assert.ok(actual <= predicted + .02 && predicted - actual < .1, JSON.stringify({predicted, actual}));
  // a stop asked for during the start clip runs on into the loop and stops at the loop's entry pose
  c.setMode('walk'); c.update(.05); c.setMode('idle');
  const later = new Set(); for (let i = 0; i < 80; i++) { c.update(.02); later.add(c.snapshot().phase); }
  assert.ok(later.has('WALK_IN_PLACE_BODY_QA') && later.has('BUILD236_WALK_STOP_BODY_QA'), [...later].join());
  assert.equal(c.snapshot().plantAnchor, false);
  c.dispose();
});

test('B255 rooms mount the same release-gated Guardian, never in guest scenes, standing where the room really has floor', async () => {
  const scene = await read('../scene-src/worlds.js');
  assert.match(scene, /const roomGuardian = world !== 'hub' && !readOnly;/);
  // Work keeps its local architecture review gate; every room waits for its world file (B256) before placing him
  assert.match(scene, /if\(roomGuardian && !\(world==='work' && window\.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW\?\.internalQaOnly===true\)\)\{\s*if\(world==='work'\)workGuardianStarted=true;\s*worldMounted\.then\(\(\)=>\{if\(!disposed\)approvedArmoredGuardian\(\);\}\);/);
  assert.match(scene, /if\(world!=='work'\|\|!roomGuardian\|\|disposed\|\|!enabled\|\|workGuardianStarted\)return false;/);
  assert.match(scene, /startWorkGuardian\(enabled\)/);
  assert.match(scene, /const legacyWingedQa=\(world==='hub'\|\|roomGuardian\) && fit\?\.schema==='staar-winged-fit-v1' && fit\.internalQaOnly===true/);
  assert.match(scene, /const wingedQa=build127Guardian\?\?legacyWingedQa;/);
  assert.match(scene, /const asset=wingedQa\?\?internal\?\?window\.STAAR_APPROVED_GUARDIAN_MODEL;/);
  // his spot: the room's own surfaces (tagged stage or the floor), clear of objects, in sight, not covering a control
  assert.match(scene, /function roomGuardianSpot\(footprint, height = 3\.7\)/);
  assert.match(scene, /cylinder\(x,\.45,z,r\*\.93,\.15,black\)\.userData\.staarGuardianStage=true/);
  assert.match(scene, /c\.coveredControls = covers\(c\); if \(c\.coveredControls\) continue;/);
  assert.match(scene, /function roomGuardianArrival\(\)/);
  assert.match(scene, /guardianArrivalPending = true;/);
  // walking: braking from the exact stopping distance inside his free space, with the planted-foot anchor
  assert.match(scene, /createFootPlantAnchor\(guardian,footMesh,footBones\)/);
  assert.match(scene, /guardianLocomotion\?\.stoppingDistance\(\)/);
  // the app registers the real rig hash for speech in every signed-in scene, so the mouth moves in the rooms too
  for (const host of ['world-scene.tsx', 'world-scene.web.tsx']) {
    const src = await read('../components/staarwardd/' + host);
    assert.doesNotMatch(src, /guardian-face-ready'\s*&&\s*world\s*===\s*'hub'/);
    assert.match(src, /setGuardianRigHash\((message|event\.data)\.modelSha256\)/);
  }
  const builder = await read('../scene-src/build.mjs');
  assert.match(builder, /local-guardian-winged-qa-'\+key\+'\.html/);
  assert.match(builder, /if\(localWingedGuardian\?\.localOnly\)\{/);
});
