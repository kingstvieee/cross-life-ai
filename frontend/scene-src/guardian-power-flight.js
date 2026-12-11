import * as T from 'three';

/** B277 Guardian power flight (option C, chosen by the founder 9 Dec 2026): Marvel-style flat flight for the wingless
 * pearl-gold Guardian. Pearl-gold aura, a light trail, strong banking, gold repulsor bursts at launch and landing,
 * a hero landing, and a dive into a portal.
 *
 * Everything is a pure function of time `t` (seconds into a sequence), so a frame can be scrubbed and rendered
 * deterministically. Nothing here touches the face, jaw or morph targets: it only turns the `flight` group and bends
 * body joints. With Reduce Motion the caller never plays a sequence.
 */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const ramp = (a, b, x) => smooth((x - a) / (b - a));
const lerp = (a, b, x) => a + (b - a) * x;

// Joint targets, radians: [pitch, spread]. Pitch is about the facing frame's x axis (positive swings a hanging limb
// backwards when the Guardian faces +z), spread about z. Calibrated against the v2 rig by rendering.
const POSES = {
  stand: {},
  // flat power flight: arms swept back along the body, fists closed, legs together and trailing
  cruise: {
    Chest: [-.12, 0], UpperArm_L: [.55, -.10], UpperArm_R: [.55, .10], Forearm_L: [-.15, 0], Forearm_R: [-.15, 0],
    Thigh_L: [.10, .02], Thigh_R: [.10, -.02], Calf_L: [-.05, 0], Calf_R: [-.05, 0],
  },
  // launch anticipation and braking: deep crouch, arms back and low
  crouch: {
    Chest: [-.55, 0], UpperArm_L: [.9, -.15], UpperArm_R: [.9, .15], Forearm_L: [-.5, 0], Forearm_R: [-.5, 0],
    Thigh_L: [-1.15, 0], Thigh_R: [-1.15, 0], Calf_L: [1.5, 0], Calf_R: [1.5, 0],
  },
  // hero landing: one knee down, one fist to the floor
  hero: {
    Chest: [-.45, 0], UpperArm_L: [.7, -.3], UpperArm_R: [-.75, .2], Forearm_L: [-.3, 0], Forearm_R: [-.55, 0],
    Thigh_L: [-1.5, 0], Calf_L: [1.6, 0], Thigh_R: [.5, 0], Calf_R: [1.55, 0],
  },
};
const JOINTS = ['Chest', 'UpperArm_L', 'UpperArm_R', 'Forearm_L', 'Forearm_R', 'Thigh_L', 'Thigh_R', 'Calf_L', 'Calf_R'];

function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(.35, outer); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; return tex;
}
const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false };

export function createPowerFlight({ flight, guardian, parent, camera, groundY = 0, reduced = false, relax = null }) {
  // B278 every pose sits on his relaxed arm hang (see armRelax), so he lands already standing the way the idle layer
  // holds him: no snap of the arms when the flight hands over.
  const BASE = !relax ? {} : {
    UpperArm_L: [relax.forward || 0, relax.L || 0], UpperArm_R: [relax.forward || 0, relax.R || 0],
    Forearm_L: [relax.elbow || 0, relax.foreL || 0], Forearm_R: [relax.elbow || 0, relax.foreR || 0],
  };
  // Measure him standing, in the flight frame.
  flight.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(guardian);
  const inv = new T.Matrix4().copy(flight.matrixWorld).invert();
  box.applyMatrix4(inv);
  const H = Math.max(.5, box.max.y - box.min.y);
  const pivot = new T.Vector3(0, box.min.y + H * .55, 0); // centre of mass: what turns horizontal
  const feetY = box.min.y;

  const joints = JOINTS.flatMap(name => {
    const joint = guardian.getObjectByName('B230_QA_Joint_' + name);
    if (!joint?.isBone) return [];
    const frameInv = flight.getWorldQuaternion(new T.Quaternion()).invert();
    const inverse = frameInv.multiply(joint.getWorldQuaternion(new T.Quaternion())).invert();
    return [{ name, joint, rest: joint.quaternion.clone(),
      pitchAxis: new T.Vector3(1, 0, 0).applyQuaternion(inverse), spreadAxis: new T.Vector3(0, 0, 1).applyQuaternion(inverse) }];
  });
  const hands = ['Hand_L', 'Hand_R'].map(n => guardian.getObjectByName('B230_QA_Joint_' + n)).filter(b => b?.isBone);
  const tmpQ = new T.Quaternion();

  function applyPose(weights) { // weights: {cruise, crouch, hero} each 0..1
    for (const { name, joint, rest, pitchAxis, spreadAxis } of joints) {
      let pitch = BASE[name]?.[0] || 0, spread = BASE[name]?.[1] || 0;
      for (const key of ['cruise', 'crouch', 'hero']) {
        const w = weights[key] || 0, target = POSES[key][name];
        if (w && target) { pitch += target[0] * w; spread += target[1] * w; }
      }
      joint.quaternion.copy(rest)
        .multiply(tmpQ.setFromAxisAngle(pitchAxis, pitch))
        .multiply(tmpQ.setFromAxisAngle(spreadAxis, spread));
    }
  }

  // ───────── effects ─────────
  const fx = new T.Group(); fx.name = 'guardian-power-flight-fx'; fx.visible = false; parent.add(fx);
  const pearl = glowTexture('rgba(255,252,240,1)', 'rgba(255,236,190,.55)'), gold = glowTexture('rgba(255,214,120,1)', 'rgba(255,170,60,.5)');
  const sprite = (map, size) => { const s = new T.Sprite(new T.SpriteMaterial({ map, ...additive, opacity: 0 })); s.scale.setScalar(size); fx.add(s); return s; };
  const aura = sprite(pearl, H * 1.5), auraGold = sprite(gold, H * .9);
  const flashes = [sprite(gold, H * .9), sprite(gold, H * .9), sprite(gold, H * .9)]; // two hands, one for the feet
  const flare = sprite(pearl, H * 3.2); // portal flash
  const TRAIL = 34;
  const trailGeo = new T.BufferGeometry();
  trailGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
  trailGeo.setAttribute('alpha', new T.BufferAttribute(new Float32Array(TRAIL * 2), 1));
  trailGeo.setAttribute('heat', new T.BufferAttribute(new Float32Array(TRAIL * 2), 1));
  const idx = []; for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  trailGeo.setIndex(idx);
  const trail = new T.Mesh(trailGeo, new T.ShaderMaterial({
    ...additive, side: T.DoubleSide,
    vertexShader: 'attribute float alpha;attribute float heat;varying float vA;varying float vH;void main(){vA=alpha;vH=heat;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying float vA;varying float vH;void main(){vec3 gold=vec3(1.,.74,.32),pearl=vec3(1.,.97,.9);gl_FragColor=vec4(mix(gold,pearl,vH)*vA*1.5,1.);}',
  }));
  trail.frustumCulled = false; fx.add(trail);
  const ring = new T.Mesh(new T.RingGeometry(.85, 1, 72), new T.MeshBasicMaterial({ color: '#ffd37a', ...additive, side: T.DoubleSide, opacity: 0 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = groundY + .012; fx.add(ring);
  const ring2 = ring.clone(); ring2.material = ring.material.clone(); ring2.material.color.set('#fff6dc'); fx.add(ring2);
  const SPARKS = 70, sparkDir = [];
  for (let i = 0; i < SPARKS; i++) { const a = i * 2.39996, e = .25 + ((i * 7) % 11) / 11 * 1.1; sparkDir.push([Math.cos(a) * 1.4, e, Math.sin(a) * 1.4]); }
  const sparkGeo = new T.BufferGeometry(); sparkGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparks = new T.Points(sparkGeo, new T.PointsMaterial({ color: '#ffd98a', size: H * .05, map: pearl, sizeAttenuation: true, ...additive, opacity: 0 }));
  sparks.frustumCulled = false; fx.add(sparks);

  const v = new T.Vector3(), side = new T.Vector3(), view = new T.Vector3();
  function groundBurst(age, power) { // age seconds since impact
    const k = age >= 0 && age < .9 ? 1 : 0;
    const r = lerp(.35, 2.5 * power, ramp(0, .55, age));
    ring.visible = ring2.visible = !!k;
    if (!k) { sparks.material.opacity = 0; return; }
    ring.scale.setScalar(r); ring.material.opacity = (1 - ramp(.05, .6, age)) * .95;
    ring2.scale.setScalar(r * .62); ring2.material.opacity = (1 - ramp(0, .4, age)) * .8;
    const p = sparkGeo.attributes.position.array;
    for (let i = 0; i < SPARKS; i++) {
      const d = sparkDir[i];
      p[i * 3] = d[0] * age * 1.9 * power; p[i * 3 + 1] = groundY + .05 + d[1] * age * 1.6 * power - 2.6 * age * age; p[i * 3 + 2] = d[2] * age * 1.9 * power;
    }
    sparkGeo.attributes.position.needsUpdate = true; sparks.material.opacity = 1 - ramp(.2, .9, age);
  }
  const flash = (s, at, age, size) => {
    s.visible = age >= 0 && age < .38;
    if (s.visible) { s.position.copy(at); s.material.opacity = 1 - ramp(0, .38, age); s.scale.setScalar(size * lerp(.5, 1.6, ramp(0, .38, age))); }
  };

  // ───────── sequence builders: each returns {duration, state(t)} ─────────
  // state(t) -> {center, yaw, pitch, roll, drop, pose:{cruise,crouch,hero}, aura, burstAge, burstPower, hide, flare}
  const yawOf = d => Math.atan2(d.x, d.z);
  function along(path, speedCurve) {
    const dirAt = u => path.getTangentAt(clamp(u, 0, 1)).normalize();
    return { at: u => path.getPointAt(clamp(speedCurve(u), 0, 1)), dir: u => dirAt(speedCurve(u)) };
  }

  function arrive(path, { cruise = 2.2 } = {}) {
    const way = along(path, p => 1 - Math.pow(1 - p, 1.7)); // fast in, braking onto the pedestal
    const land = cruise, kneel = .16, hold = .6, rise = .7, duration = cruise + kneel + hold + rise;
    const state = t => {
      const p = clamp(t / cruise), start = path.getPointAt(0);
      const d = way.dir(p), speed01 = 1 - ramp(.62, 1, p);
      const yawNow = yawOf(d), yawAhead = yawOf(way.dir(clamp(p + .04))), turn = Math.atan2(Math.sin(yawAhead - yawNow), Math.cos(yawAhead - yawNow));
      const flare = ramp(.7, 1, p), landed = t >= land;
      const kn = landed ? ramp(land, land + kneel, t) * (1 - ramp(land + kneel + hold, duration, t)) : 0;
      const pitchFlat = lerp(1.38, .0, ramp(.66, 1, p)); // flat ~79 degrees, then upright to land
      return {
        center: landed ? new T.Vector3(0, 0, 0).add(pivot) : way.at(p).clone().add(pivot),
        yaw: lerp(yawNow, 0, flare), pitch: landed ? 0 : pitchFlat, roll: landed ? 0 : clamp(-turn * 9, -.75, .75) * (1 - flare),
        drop: kn * H * .3,
        pose: { cruise: landed ? 0 : (1 - flare) * speed01 * .0 + (1 - flare), crouch: landed ? 0 : flare * .9, hero: kn },
        aura: landed ? 0 : (.35 + .65 * speed01) * (1 - ramp(.9, 1, p)),
        trailLen: landed ? 0 : speed01,
        burst: landed ? { age: t - land, power: 1 } : { age: -1, power: 1 },
        brake: !landed && p > .78 ? { age: (p - .78) * cruise, at: 'feet' } : null,
        start,
      };
    };
    return { kind: 'arrive', duration, state, sampleCenter: t => state(clamp(t, 0, land - 1e-3)).center };
  }

  // depart: crouch on the pedestal, repulsor burst, a lap around the hub, then a dive into the portal at `target`.
  function depart(target, { around = true } = {}) {
    const T0 = .38, fly = 2.8, duration = T0 + fly;
    const pts = around
      ? [[0, 0, 0], [-.5, 1.6, .9], [-2.7, 2.7, .6], [-3.7, 2.8, -1.9], [-1.5, 2.9, -4.1], null].map(p => p && new T.Vector3(...p))
      : [new T.Vector3(0, 0, 0), null];
    pts[pts.length - 1] = target.clone();
    const mid = pts[pts.length - 2].clone().lerp(target, .5); pts.splice(pts.length - 1, 0, mid);
    const path = new T.CatmullRomCurve3(pts, false, 'centripetal');
    const way = along(path, p => p * p * (3 - 2 * p) * .35 + p * p * p * .65); // slow lift-off, then accelerating dive
    const state = t => {
      const p = clamp((t - T0) / fly), going = t >= T0, d = way.dir(p);
      const yawNow = yawOf(d), yawAhead = yawOf(way.dir(clamp(p + .035))), turn = Math.atan2(Math.sin(yawAhead - yawNow), Math.cos(yawAhead - yawNow));
      const crouch = going ? 0 : ramp(0, T0, t), lift = ramp(0, .22, p), diveDrop = d.y < -.3 ? 1 : 0;
      const pos = going ? way.at(p).clone() : new T.Vector3(0, -crouch * H * .16, 0);
      const pitchTo = clamp(Math.PI / 2 - Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.85, .5, 1.75);
      return {
        center: pos.add(pivot), yaw: going ? yawNow : 0, pitch: going ? lerp(0, pitchTo, lift) : 0,
        roll: going ? clamp(-turn * 9, -.85, .85) * lift : 0, drop: 0,
        pose: { cruise: going ? lift : 0, crouch, hero: 0 },
        aura: going ? clamp(.25 + .75 * lift, 0, 1) * (1 - ramp(.95, 1, p)) : crouch * .5,
        trailLen: going ? lift * (1 + diveDrop * .6) : 0,
        burst: going ? { age: t - T0, power: .75 } : { age: -1, power: 1 },
        hide: p >= .985, flare: p > .9 ? ramp(.9, 1, p) : (going ? 0 : 0),
        brake: null,
      };
    };
    return { kind: 'depart', duration, state, sampleCenter: t => state(clamp(t, 0, duration)).center, launchPoint: new T.Vector3(0, 0, 0),
      target: target.clone(), T0, fly, height: H };
  }

  // ───────── playback ─────────
  const q = new T.Quaternion(), qa = new T.Quaternion(), qb = new T.Quaternion(), qc = new T.Quaternion();
  function play(seq, t) {
    const s = seq.state(t);
    qa.setFromAxisAngle(new T.Vector3(0, 1, 0), s.yaw); qb.setFromAxisAngle(new T.Vector3(0, 0, 1), s.roll); qc.setFromAxisAngle(new T.Vector3(1, 0, 0), s.pitch);
    q.copy(qa).multiply(qb).multiply(qc);
    flight.quaternion.copy(q);
    flight.position.copy(s.center).sub(v.copy(pivot).applyQuaternion(q)); flight.position.y -= s.drop;
    flight.visible = !s.hide; applyPose(s.pose);
    flight.updateMatrixWorld(true);
    fx.visible = true;
    // aura follows the body centre
    const c = s.center.clone(); c.y -= s.drop;
    aura.position.copy(c); auraGold.position.copy(c);
    aura.material.opacity = .32 * s.aura; auraGold.material.opacity = .5 * s.aura * (.85 + .15 * Math.sin(t * 24));
    // trail: past body-centre positions
    const pos = trailGeo.attributes.position.array, al = trailGeo.attributes.alpha.array, hv = trailGeo.attributes.heat.array;
    camera.getWorldPosition(view); parent.worldToLocal(view);
    const span = .62 * s.trailLen + .0001;
    for (let i = 0; i < TRAIL; i++) {
      const tt = Math.max(0, t - .1 * (s.trailLen > .01 ? 1 : 0) - (i / (TRAIL - 1)) * span), cc = seq.sampleCenter(tt), nx = seq.sampleCenter(Math.max(0, tt - .02));
      v.copy(cc).sub(nx); if (v.lengthSq() < 1e-8) v.set(0, 0, 1); v.normalize();
      side.copy(v).cross(v.set(view.x - cc.x, view.y - cc.y, view.z - cc.z)).normalize();
      const w = H * .1 * Math.pow(1 - i / (TRAIL - 1), 1.2) * (s.trailLen > .01 ? 1 : 0);
      pos.set([cc.x + side.x * w, cc.y + side.y * w, cc.z + side.z * w, cc.x - side.x * w, cc.y - side.y * w, cc.z - side.z * w], i * 6);
      const a = Math.pow(1 - i / (TRAIL - 1), 1.5) * s.trailLen * .75; al[i * 2] = al[i * 2 + 1] = a; hv[i * 2] = hv[i * 2 + 1] = 1 - i / (TRAIL - 1);
    }
    trailGeo.attributes.position.needsUpdate = trailGeo.attributes.alpha.needsUpdate = trailGeo.attributes.heat.needsUpdate = true;
    // bursts: ground ring + sparks, repulsor flashes at both hands and the feet
    groundBurst(s.burst.age, s.burst.power);
    const feet = new T.Vector3(0, feetY, 0).applyQuaternion(q).add(flight.position);
    const handPos = hands.map(h => parent.worldToLocal(h.getWorldPosition(new T.Vector3())));
    const age = s.burst.age;
    flash(flashes[0], handPos[0] ?? feet, age, H * .6); flash(flashes[1], handPos[1] ?? feet, age, H * .6);
    if (s.brake) { flash(flashes[2], feet, s.brake.age, H * .8); } else flash(flashes[2], feet.setY(groundY + .05), age, H * .9);
    flare.visible = (s.flare || 0) > 0; if (flare.visible) { flare.position.copy(c); flare.material.opacity = Math.sin(Math.PI * s.flare) * 1; flare.scale.setScalar(H * (1 + 3.2 * s.flare)); }
    return s;
  }
  function rest() {
    flight.position.set(0, 0, 0); flight.quaternion.identity(); flight.visible = true;
    applyPose({}); // his relaxed standing arms (BASE), exactly what the idle layer holds next frame
    fx.visible = false; flight.updateMatrixWorld(true);
  }
  function dispose() { parent.remove(fx); fx.traverse(o => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); }); }
  return { arrive, depart, play, rest, dispose, height: H, pivot };
}

/** B277 chase camera for the portal dive, so the dive reads clearly from the hub camera: the camera swings in behind
 * the Guardian and off to one side as he launches, follows him round the hub and into the dive, brakes short of the
 * portal while he plunges in, holds on the flash, then hands back to the orbit camera. Pure function of `t` on a
 * `depart` sequence; returns positions in the sequence's (stage mount) frame and `w`, the blend weight from the orbit
 * camera (0) to the chase (1). `side` (+1 / -1) is which side of his line the camera rides: pick it with
 * diveChaseSide so the swing starts on the side the orbit camera is already on.
 */
// Offsets are in Guardian heights. The camera stays above him at about the hub camera's own downward tilt (~21
// degrees), so the skyline backdrop keeps its sky and he reads against the floor rings.
export const DIVE_CHASE = { blendIn: .7, hold: .5, blendOut: .8, back: 1.9, side: .9, up: .85, brakeAt: .86 };
const UP = new T.Vector3(0, 1, 0);
function chaseDir(seq, tc, out) {
  const H = seq.height, a = seq.sampleCenter(Math.max(0, tc - .3)), b = seq.sampleCenter(tc + .05);
  const first = seq.sampleCenter(seq.T0 + seq.fly * .2).sub(seq.sampleCenter(0)).setY(0).normalize().multiplyScalar(H * .25);
  out.subVectors(b, a).add(first); out.y *= .25; // mostly level: the camera rides above his line, not under it
  return out.lengthSq() < 1e-10 ? out.set(0, 0, 1) : out.normalize();
}
export function diveChaseSide(seq, cameraLocal) {
  const d = chaseDir(seq, seq.T0, new T.Vector3()), s = new T.Vector3().crossVectors(d, UP);
  return s.dot(new T.Vector3().subVectors(cameraLocal, seq.sampleCenter(0))) >= 0 ? 1 : -1;
}
export function diveChase(seq, t, side = 1, out = { pos: new T.Vector3(), look: new T.Vector3(), w: 0 }) {
  const C = DIVE_CHASE, H = seq.height, end = seq.T0 + seq.fly * C.brakeAt;
  const tc = Math.min(t, end), c = seq.sampleCenter(tc), d = chaseDir(seq, tc, new T.Vector3());
  const s = new T.Vector3().crossVectors(d, UP).normalize().multiplyScalar(side);
  out.pos.copy(c).addScaledVector(d, -H * C.back).addScaledVector(s, H * C.side).addScaledVector(UP, H * C.up);
  const p = clamp((t - seq.T0) / seq.fly);
  // eyes on him (a little ahead) the whole way; only as he reaches the portal does the aim settle on it
  out.look.copy(seq.sampleCenter(Math.min(t + .08, seq.duration))).lerp(seq.target, .3 * ramp(.7, .95, p) + .7 * ramp(.95, 1, p));
  out.w = ramp(0, C.blendIn, t) * (1 - ramp(seq.duration + C.hold, seq.duration + C.hold + C.blendOut, t));
  return out;
}
