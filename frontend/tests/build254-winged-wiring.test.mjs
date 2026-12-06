import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {AnimationClip, Bone, Box3, Group, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack} from '../scene-src/node_modules/three/build/three.module.js';
import {loadPrivateWingedGuardian, PRIVATE_B254_WINGED_PREFITTED_SHA256} from '../scene-src/private-winged-guardian.mjs';
import {verifiedDonorFit, VERIFIED_DONOR_FITS} from '../scene-src/guardian-winged-fit.js';
import {createGuardianLocomotion, readRootMotion} from '../scene-src/guardian-locomotion.js';
import {validateLockedGuardianWingedFinish, validateLockedGuardianArmorFinish, LOCKED_GUARDIAN_WINGED_FINISH} from '../scene-src/locked-guardian-armor-finish.mjs';
import {assertGuardianModelNotRejected, PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256} from '../scene-src/approved-guardian-asset.mjs';

test('B254 is a single pinned file; an unknown body still needs the exact face donor', async () => {
  assert.match(PRIVATE_B254_WINGED_PREFITTED_SHA256, /^[a-f0-9]{64}$/);
  const dir = await mkdtemp(path.join(tmpdir(), 'b254-'));
  try {
    const body = path.join(dir, 'body.glb'); await writeFile(body, 'not the B254 file');
    await assert.rejects(loadPrivateWingedGuardian({STAAR_LOCAL_WINGED_GUARDIAN_QA_GLB: body}), /exact face donor/);
    await assert.rejects(loadPrivateWingedGuardian({STAAR_LOCAL_WINGED_GUARDIAN_QA_GLB: body, STAAR_LOCAL_GUARDIAN_FACE_QA_GLB: body}), /Unexpected local/);
    await assert.rejects(loadPrivateWingedGuardian({STAAR_LOCAL_WINGED_GUARDIAN_QA_GLB: body, CI: '1'}), /only be bundled for local QA/);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('B254 can never pass the production importer, whatever receipt is paired with it', () => {
  assert.equal(PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256, PRIVATE_B254_WINGED_PREFITTED_SHA256);
  assert.throws(() => assertGuardianModelNotRejected(PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256), /b254_private_winged_review/);
});

test('verified donor fit replaces the 23% too-large bounding-box rule', () => {
  const f = VERIFIED_DONOR_FITS[0];
  const exact = new Box3(new Vector3(...f.faceMin), new Vector3(...f.faceMax));
  const fit = verifiedDonorFit(exact);
  assert.ok(fit && Math.abs(fit.scale - .321307926580521) < 1e-12);
  // the old rule: median of (winged head box incl. collar / donor box) = 0.397 -> 23% too large
  const old = [.3473 / .67618, .337 / .85, .3030 / .77492].sort((a, b) => a - b)[1];
  assert.ok(old / fit.scale > 1.2, 'old rule was ~23% too large');
  const shifted = new Box3(exact.min.clone().addScalar(.01), exact.max.clone());
  assert.equal(verifiedDonorFit(shifted), null, 'an unverified donor is refused, never guessed');
});

const LEGS = ['Pelvis', 'Spine', 'Chest', 'UpperArm_L', 'UpperArm_R', 'Forearm_L', 'Forearm_R', 'Thigh_L', 'Thigh_R', 'Calf_L', 'Calf_R', 'Foot_L', 'Foot_R'];
const NAMES = ['WALK_IN_PLACE_BODY_QA', 'RUN_IN_PLACE_BODY_QA', 'BUILD236_WALK_START_BODY_QA', 'BUILD236_WALK_STOP_BODY_QA', 'BUILD236_RUN_START_BODY_QA', 'BUILD236_RUN_STOP_BODY_QA'];
const body = () => {
  const root = new Group(); let parent = root;
  for (const j of LEGS) { const b = new Bone(); b.name = 'B230_QA_Joint_' + j; parent.add(b); if (j === 'Pelvis') parent = b; }
  const clips = NAMES.map(n => new AnimationClip(n, 1, LEGS.map(j => j === 'Pelvis'
    ? new VectorKeyframeTrack('B230_QA_Joint_Pelvis.position', [0, 1], [0, 1, 0, 0, 1, 0])
    : new QuaternionKeyframeTrack('B230_QA_Joint_' + j + '.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]))));
  return {root, clips};
};
const extras = speed => ({STAAR_B254_Locomotion: {schema: 'staar-guardian-root-motion-v1', clips: Object.fromEntries(NAMES.map(n => {
  const k = 121, loop = n.endsWith('PLACE_BODY_QA');
  return [n, {duration: 1, fps: 120, loop, right_m: Array(k).fill(0), forward_m: Array.from({length: k}, (_, i) => speed * i / 120)}];
}))}});

test('root motion moves the Guardian by exactly the planted-foot stride, and only when walking', () => {
  const {root, clips} = body(); let forward = 0, right = 0;
  const loco = createGuardianLocomotion(root, clips, {approvedAsset: true, rootMotion: readRootMotion(extras(1.45)),
    onRootMotion: (r, f) => { right += r; forward += f; }});
  assert.equal(loco.ready, true); assert.equal(loco.snapshot().rootMotion, true);
  for (let i = 0; i < 30; i++) loco.update(1 / 30);
  assert.equal(forward, 0, 'idle never travels');
  loco.setMode('walk');
  for (let i = 0; i < 90; i++) loco.update(1 / 30);                // start clip, 0.12 s cross-fade, then the loop
  assert.ok(forward > 1.45 * 3 - .25 && forward <= 1.45 * 3 + 1e-9, 'start + loop travel: ' + forward);
  const before = forward;
  for (let i = 0; i < 60; i++) loco.update(1 / 30);                // 2 s of steady walking, wrapping the loop twice
  assert.ok(Math.abs(forward - before - 2.9) < 1e-6, 'steady walk travels exactly 1.45 m/s: ' + (forward - before));
  assert.equal(right, 0);
  assert.equal(readRootMotion({STAAR_B254_Locomotion: {schema: 'other'}}), null);
  const still = createGuardianLocomotion(body().root, body().clips, {approvedAsset: true});
  assert.equal(still.snapshot().rootMotion, false, 'files without the curve stay in place');
});

test('winged-body finish lock: exact locked textures, reversible variant, founder record', () => {
  const spec = LOCKED_GUARDIAN_WINGED_FINISH;
  const bin = Buffer.alloc(12 * 8);
  const gltf = {
    extras: {STAAR_Guardian_Winged_Armor_Finish_Lock: {schema: spec.schema, founderSelected: spec.founderSelected,
      finishReference: {build229SourceSha256: spec.build229SourceSha256}, wingedBodySourceSha256: spec.wingedBodySourceSha256,
      defaultVariantIndex: 1, alternateVariantIndex: 0, alternateNotApprovedAsDefault: true}},
    extensions: {KHR_materials_variants: {variants: [{name: 'Winged original - review only'}, {name: spec.materialVariantName}]}},
    bufferViews: Array.from({length: 6}, (_, i) => ({byteOffset: i * 8, byteLength: 8})),
    images: Array.from({length: 6}, (_, i) => ({bufferView: i})), textures: Array.from({length: 6}, (_, i) => ({source: i})),
    materials: [0, 1, 2].map(i => ({pbrMetallicRoughness: {metallicFactor: 1, roughnessFactor: 1, baseColorTexture: {index: 2 * i}, metallicRoughnessTexture: {index: 2 * i + 1}}}))
      .concat([0, 1, 2].map(() => ({pbrMetallicRoughness: {}}))),
    meshes: [{name: 'STAARWAARDD_Guardian_Winged_Body', primitives: [0, 1, 2].map(i => ({material: i,
      extensions: {KHR_materials_variants: {mappings: [{material: i, variants: [1]}, {material: 3 + i, variants: [0]}]}}}))}],
  };
  const pinned = spec.lockedTextures.flat();
  const sha = b => pinned[b.byteOffset / 8];                            // stands in for SHA-256 of each image's bytes
  assert.equal(validateLockedGuardianArmorFinish(gltf, bin, sha).wingedBody, true);
  assert.throws(() => validateLockedGuardianWingedFinish(gltf, bin, () => 'f'.repeat(64)), /locked_texture_mismatch/);
  const noVariant = structuredClone(gltf); noVariant.extensions.KHR_materials_variants.variants[1].name = 'chrome';
  assert.throws(() => validateLockedGuardianWingedFinish(noVariant, bin, sha), /missing_black_variant/);
  const notDefault = structuredClone(gltf); notDefault.extras.STAAR_Guardian_Winged_Armor_Finish_Lock.defaultVariantIndex = 0;
  assert.throws(() => validateLockedGuardianWingedFinish(notDefault, bin, sha), /missing_winged_founder_lock/);
  // a GLB without the winged record still goes through the original Build 229 / 232 rules
  assert.throws(() => validateLockedGuardianArmorFinish({}, bin, sha), /missing_founder_lock/);
});
