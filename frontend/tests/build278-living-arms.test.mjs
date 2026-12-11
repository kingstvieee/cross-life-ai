import test from 'node:test';
import assert from 'node:assert/strict';
import {Group, Bone, Quaternion, Vector3} from '../scene-src/node_modules/three/build/three.module.js';
import {armRelax, createGuardianGait, ARM_HANG} from '../scene-src/guardian-gait.js';
import {createGuardianIdle} from '../scene-src/guardian-idle.js';

const DEG = Math.PI / 180, X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
// A rig built like the Guardian's (glTF bones: +Y runs along the bone towards its child), arms held 20 degrees out
// and forearms 6 degrees further: the A-pose habit armRelax exists to fix.
function rig() {
  const frame = new Group(), root = new Group(); frame.add(root);
  const make = (name, pos, quat, parent) => { const b = new Bone(); b.name = 'B230_QA_Joint_' + name; b.position.copy(pos); b.quaternion.copy(quat); root.add(b); root.updateMatrixWorld(true); parent?.attach(b); return b; };
  const down = out => new Quaternion().setFromAxisAngle(Z, out).multiply(new Quaternion().setFromAxisAngle(X, Math.PI));
  const up = new Quaternion();
  const pelvis = make('Pelvis', new Vector3(0, 1, 0), up), spine = make('Spine', new Vector3(0, 1.15, 0), up, pelvis), chest = make('Chest', new Vector3(0, 1.35, 0), up, spine);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const shoulder = new Vector3(k * .2, 1.5, 0), elbow = shoulder.clone().add(new Vector3(k * Math.sin(20 * DEG), -Math.cos(20 * DEG), 0).multiplyScalar(.3));
    const ua = make('UpperArm_' + s, shoulder, down(k * 20 * DEG), chest);
    const fa = make('Forearm_' + s, elbow, down(k * 26 * DEG), ua);
    make('Hand_' + s, elbow.clone().add(new Vector3(k * Math.sin(26 * DEG), -Math.cos(26 * DEG), 0).multiplyScalar(.27)), down(k * 26 * DEG), fa);
    const th = make('Thigh_' + s, new Vector3(k * .1, 1, 0), down(0), pelvis), ca = make('Calf_' + s, new Vector3(k * .1, .55, 0), down(0), th);
    make('Foot_' + s, new Vector3(k * .1, .1, 0), down(0), ca);
  }
  frame.updateMatrixWorld(true);
  return {frame, root, get: n => root.getObjectByName('B230_QA_Joint_' + n)};
}
const pos = b => { b.updateWorldMatrix(true, false); return b.getWorldPosition(new Vector3()); };
const outAngle = (a, b, k) => { const d = pos(b).sub(pos(a)); return Math.atan2(k * d.x, -d.y); }; // + = out from his side
const elbowBend = (s, r) => { const u = pos(r.get('Forearm_' + s)).sub(pos(r.get('UpperArm_' + s))).normalize(), f = pos(r.get('Hand_' + s)).sub(pos(r.get('Forearm_' + s))).normalize(); return Math.acos(Math.min(1, u.dot(f))); };

test('B278 arms hang naturally: out from his sides (never pressed into his armour), elbows soft, wrists curled', () => {
  const r = rig(), relax = armRelax(r.root, r.frame);
  const idle = createGuardianIdle(r.root, r.frame, {relax});
  for (let i = 0; i < 300; i++) idle.update(1 / 30);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const upper = outAngle(r.get('UpperArm_' + s), r.get('Forearm_' + s), k) / DEG, fore = outAngle(r.get('Forearm_' + s), r.get('Hand_' + s), k) / DEG;
    assert.ok(upper > 4 && upper < 12, `${s} upper arm hangs ~${ARM_HANG.upperOut / DEG} degrees out, got ${upper.toFixed(1)}`);
    assert.ok(fore > upper, `${s} hand hangs clear of the thigh (forearm ${fore.toFixed(1)} beyond upper ${upper.toFixed(1)})`);
    assert.ok(elbowBend(s, r) > 10 * DEG, `${s} elbow is softly bent, not locked straight`);
    const hand = pos(r.get('Hand_' + s)), shoulder = pos(r.get('UpperArm_' + s));
    assert.ok(hand.z > shoulder.z, `${s} the arm hangs a touch forward of the shoulder`);
  }
  assert.ok(relax.wrist < 0 && relax.elbow < 0 && relax.forward < 0);
});

test('B278 standing arms are never still and never mirror each other', () => {
  const r = rig(), idle = createGuardianIdle(r.root, r.frame, {relax: armRelax(r.root, r.frame)});
  for (let i = 0; i < 60; i++) idle.update(1 / 30);
  const sample = () => [outAngle(r.get('UpperArm_L'), r.get('Forearm_L'), 1), outAngle(r.get('UpperArm_R'), r.get('Forearm_R'), -1), pos(r.get('Hand_L')).z, pos(r.get('Hand_R')).z];
  const a = sample(); for (let i = 0; i < 75; i++) idle.update(1 / 30); const b = sample();
  assert.ok(Math.abs(b[2] - a[2]) > 1e-3 && Math.abs(b[3] - a[3]) > 1e-3, 'both hands move');
  assert.ok(Math.abs((b[2] - a[2]) - (b[3] - a[3])) > 5e-4, 'left and right move differently');
});

test('B278 walk to stand hands over without a pop of the arms', () => {
  const r = rig(), relax = armRelax(r.root, r.frame);
  const gait = createGuardianGait(r.root, r.frame, {relax});
  assert.equal(gait.ready, true);
  gait.apply(1 / 30, 'settle'); // the clip holds the body, gait weight ~0: relaxed arms only
  const walking = ['UpperArm_L', 'UpperArm_R', 'Forearm_L', 'Forearm_R'].map(n => r.get(n).quaternion.clone());
  const fresh = rig(), idle2 = createGuardianIdle(fresh.root, fresh.frame, {relax: armRelax(fresh.root, fresh.frame)});
  idle2.update(1e-6); // first frame after the clip lets go: idle weight ~0
  ['UpperArm_L', 'UpperArm_R', 'Forearm_L', 'Forearm_R'].forEach((n, i) =>
    assert.ok(fresh.get(n).quaternion.angleTo(walking[i]) < .25 * DEG, n + ' holds the same pose across the handoff'));
});

test('B278 Reduce Motion: he stands relaxed but nothing moves', () => {
  const r = rig(), idle = createGuardianIdle(r.root, r.frame, {reducedMotion: true, relax: armRelax(r.root, r.frame)});
  assert.equal(idle.ready, false);
  const before = pos(r.get('Hand_L')); idle.update(1); assert.ok(pos(r.get('Hand_L')).distanceTo(before) < 1e-9);
  const upper = outAngle(r.get('UpperArm_L'), r.get('Forearm_L'), 1) / DEG;
  assert.ok(upper > 4 && upper < 12, 'arms relaxed, not held out, under Reduce Motion: ' + upper.toFixed(1));
  assert.ok(elbowBend('L', r) > 10 * DEG);
});
