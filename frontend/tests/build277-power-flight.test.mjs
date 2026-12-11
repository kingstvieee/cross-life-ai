import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Vector3, CatmullRomCurve3} from '../scene-src/node_modules/three/build/three.module.js';
import {diveChase, diveChaseSide, DIVE_CHASE} from '../scene-src/guardian-power-flight.js';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// A dive shaped like depart(): a short crouch, then a climbing lap round the stage and a drop into the portal.
const H = 3.15, T0 = .38, fly = 2.8;
const path = new CatmullRomCurve3([[0, 0, 0], [-.5, 1.6, .9], [-2.7, 2.7, .6], [-3.7, 2.8, -1.9], [-1.5, 2.9, -4.1], [2, 2.2, -5], [5, 1.5, -6]]
  .map(p => new Vector3(...p)), false, 'centripetal');
const seq = {T0, fly, duration: T0 + fly, height: H, target: new Vector3(5, 1.5, -6),
  sampleCenter: t => path.getPointAt(Math.min(1, Math.max(0, (t - T0) / fly))).add(new Vector3(0, H * .55, 0))};

test('B277 dive chase: blends in from the orbit camera, follows, holds on the portal, then hands back', () => {
  assert.equal(diveChase(seq, 0).w, 0);
  assert.equal(diveChase(seq, 1.6).w, 1);
  assert.equal(diveChase(seq, seq.duration + DIVE_CHASE.hold - .01).w, 1, 'holds on the portal flash');
  assert.equal(diveChase(seq, seq.duration + DIVE_CHASE.hold + DIVE_CHASE.blendOut).w, 0, 'returns to the hub camera');
});

test('B277 dive chase: the camera rides behind him, to one side and above, with him in its aim', () => {
  for (const t of [1, 1.6, 2.2]) {
    const {pos, look} = diveChase(seq, t, 1), c = seq.sampleCenter(t);
    const ahead = seq.sampleCenter(t + .05).sub(seq.sampleCenter(t - .3)).setY(0).normalize();
    assert.ok(pos.clone().sub(c).setY(0).dot(ahead) < 0, 'behind him at ' + t);
    assert.ok(pos.y > c.y + H * .5, 'above him at ' + t);
    assert.ok(look.distanceTo(c) < H, 'aimed at him at ' + t);
    const right = diveChase(seq, t, 1).pos, left = diveChase(seq, t, -1).pos;
    assert.ok(right.distanceTo(left) > H, 'side flips the camera to the other side of his line');
  }
  // past the brake point the camera stops while he plunges on, and the aim settles on the portal
  assert.ok(diveChase(seq, seq.duration).pos.distanceTo(diveChase(seq, T0 + fly * DIVE_CHASE.brakeAt).pos) < 1e-9);
  assert.ok(diveChase(seq, seq.duration + .3).look.distanceTo(seq.target) < 1e-6);
});

test('B277 dive chase: it starts on the side the hub camera is already on', () => {
  const start = seq.sampleCenter(0);
  const a = diveChaseSide(seq, start.clone().add(new Vector3(8, 5, 0))), b = diveChaseSide(seq, start.clone().add(new Vector3(-8, 5, 0)));
  assert.notEqual(a, b);
});

test('B277 hub: a portal tap plays the dive with the hub chase camera; Reduce Motion never flies', async () => {
  const scene = await read('../scene-src/worlds.js');
  const enter = scene.slice(scene.indexOf('    function enter(i) {'), scene.indexOf('    const skipIntro'));
  assert.match(enter, /hubPowerFlight && !reduced && !st\.diving/);
  assert.match(enter, /st\.chase = hubChase\(diveChase\(seq, t, side, pose\)\)/);
  assert.match(enter, /st\.chase = null; hubPowerFlight\.pf\.rest\(\)/);
  assert.match(scene, /if \(st\.chase\?\.w > 0\) \{ \/\/ B277 dive chase/);
  assert.match(scene, /if \(!st\.diving && !st\.chase\) stage\.mount\.rotation\.y \+=/, 'the stage holds still while he dives');
  assert.match(scene, /if \(reduced\) \{ land\(\); return; \}\n    flight\.visible = false;\n    if \(!wingPose\) \{ \/\/ B277/);
});

test('B277 rooms: he walks in (or appears in a portal) and never flies', async () => {
  const scene = await read('../scene-src/worlds.js');
  const arrival = scene.slice(scene.indexOf('  function roomGuardianArrival() {'), scene.indexOf('  // B266 room-to-room travel.'));
  assert.match(arrival, /if \(reduced\) \{ land\(\); return; \}/);
  assert.match(arrival, /if \(portalWalkIn\(state, land\)\) return;/);
  assert.match(arrival, /portalAppear\(state, land, height\)/);
  for (const flying of [/guardianArrivalSpline/, /guardianFlightRig/, /createPowerFlight/, /flightJoints/]) assert.doesNotMatch(arrival, flying);
  assert.doesNotMatch(scene, /ROOM_GUARDIAN_FLIGHT/);
});

test('B277 QA hooks only exist behind STAAR_FLIGHT_QA, which the shipped scene never sets', async () => {
  const scene = await read('../scene-src/worlds.js'), build = await read('../scene-src/build.mjs');
  assert.match(scene, /if \(window\.STAAR_FLIGHT_QA === true\) \{ \/\/ render\/QA only, never set in the shipped scene: a plain stand-in/);
  assert.doesNotMatch(build, /STAAR_FLIGHT_QA/);
});
