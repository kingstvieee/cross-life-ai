import {Quaternion, Vector3} from 'three';

/** B269 a living walk, layered on the Guardian's walk and run clips.
 *
 * The clips move his legs well but the rest of him is stiff: his arms swing about 14 degrees, his hips and
 * head never turn, and his two knees bend differently (a slight limp). A real walk is one movement through the
 * whole body, so this layer reads where his legs are in the stride from the clip itself and adds:
 *   - arms swinging against the legs (left arm back as the left leg comes through), elbows softly bent;
 *   - hips turning into each stride, the chest turning the other way, the head steady and looking ahead;
 *   - the hip of the swinging leg dropping a little at mid-stance, the spine keeping him upright;
 *   - both knees bending alike (each scaled toward the mean of the two).
 * It runs right after the clip is applied and before the ground guard and the planted-foot anchor, so his feet
 * are still held to the floor afterwards (no slide). It never touches the face, jaw or any morph target.
 * Joint axes are taken in the character frame, exactly as the idle layer does, so the motion is the same however
 * he is turned. Joints the clip does not animate are written from rest; animated joints are offset from the clip.
 */
const RIG = 'B230_QA_Joint_';
const DEG = Math.PI / 180;
const GAIN = Object.freeze({arm: .9, elbow: 5 * DEG, forwardElbow: .45, hipYaw: .22, chestYaw: .14, hipDrop: 3.2 * DEG});
// B278 a living rest pose for the arms (founder: "his arms shouldn't be hitched at his side like a robot"). A relaxed
// man's arms do not hang dead straight against his body: the upper arm hangs a little out (more in armour) and a
// touch forward, the elbow is softly bent and the wrist curls in. Angles in the character frame; negative pitch is
// forward / flexed, as the walk clips use it.
export const ARM_HANG = Object.freeze({upperOut: 8 * DEG, foreOut: 10 * DEG, forward: -3.5 * DEG, elbow: -15 * DEG, wrist: -7 * DEG});
const NAMES = ['Pelvis', 'Spine', 'Chest', 'UpperArm_L', 'UpperArm_R', 'Forearm_L', 'Forearm_R', 'Thigh_L', 'Thigh_R', 'Calf_L', 'Calf_R'];

/** Arms that hang relaxed. A captured rest pose often holds the arms out from the body (a T- or A-pose habit).
 * Measured once from the rig: how far each upper arm leans out from straight down in the character frame, and the
 * turn about the frame's forward axis that brings it in to ARM_HANG.upperOut (never more than 14 degrees), and the
 * forearm to ARM_HANG.foreOut so the hands hang clear of his thighs. B278: these used to turn the arms slightly
 * past vertical, into his armour, which pinned them to his sides. Returned per side; 0 where the arms already hang
 * close; also carries the rest bend (hang forward, elbow, wrist). Used by idle and gait. */
export function armRelax(root, frame) {
  const out = {L: 0, R: 0, foreL: 0, foreR: 0, forward: ARM_HANG.forward, elbow: ARM_HANG.elbow, wrist: ARM_HANG.wrist};
  if (!root || !frame) return out;
  frame.updateWorldMatrix(true, true); root.updateWorldMatrix(true, true);
  for (const s of ['L', 'R']) {
    const up = root.getObjectByName(RIG + 'UpperArm_' + s), fore = root.getObjectByName(RIG + 'Forearm_' + s);
    if (!up || !fore) continue;
    const a = frame.worldToLocal(up.getWorldPosition(new Vector3())), b = frame.worldToLocal(fore.getWorldPosition(new Vector3()));
    const out_ = Math.atan2(Math.abs(b.x - a.x), Math.max(1e-4, a.y - b.y));
    const sign = -Math.sign(a.x || 1), upper = Math.min(14 * DEG, Math.max(0, out_ - ARM_HANG.upperOut));
    out[s] = sign * upper;
    // the forearm (its bone runs along local +Y) often angles further out at the elbow: that is what holds the hands
    // out like a gunslinger's. Bring it to ARM_HANG.foreOut, after the upper arm's own turn.
    const q = new Quaternion(), fq = new Quaternion(); frame.getWorldQuaternion(fq).invert();
    const dir = new Vector3(0, 1, 0).applyQuaternion(fq.multiply(fore.getWorldQuaternion(q)));
    const foreOut = Math.atan2(Math.abs(dir.x), Math.max(1e-4, -dir.y)) - upper;
    out['fore' + s] = sign * Math.min(12 * DEG, Math.max(0, foreOut - ARM_HANG.foreOut));
  }
  return out;
}

export function createGuardianGait(root, frame, {reducedMotion = false, animated = new Set(), relax = {L: 0, R: 0, forward: 0, elbow: 0}} = {}) {
  const none = {ready: false, apply() {}, snapshot: () => ({schema: 'staar-guardian-gait-v1', ready: false})};
  if (!root || !frame || reducedMotion) return none;
  const J = {}, fi = new Quaternion(), wq = new Quaternion(), p = new Vector3();
  frame.updateWorldMatrix(true, true); root.updateWorldMatrix(true, true);
  frame.getWorldQuaternion(fi).invert();
  const bind = (name, joint) => {
    const inverse = fi.clone().multiply(joint.getWorldQuaternion(wq)).invert();
    J[name] = {joint, rest: joint.quaternion.clone(), clip: animated.has(joint.name),
      x: new Vector3(1, 0, 0).applyQuaternion(inverse).normalize(), y: new Vector3(0, 1, 0).applyQuaternion(inverse).normalize(),
      z: new Vector3(0, 0, 1).applyQuaternion(inverse).normalize()};
  };
  for (const name of NAMES) { const joint = root.getObjectByName(RIG + name); if (joint) bind(name, joint); }
  const head = root.getObjectByName('Head'); if (head) bind('Head', head);
  if (NAMES.some(n => !J[n])) return none;
  // which side his left is on in the character frame (+X or -X)
  const side = Math.sign(frame.worldToLocal(J.Thigh_L.joint.getWorldPosition(p)).x) || 1;
  const rel = new Quaternion(), restInverse = new Quaternion(), step = new Quaternion();
  const pitch = j => { rel.copy(restInverse.copy(j.rest).invert()).multiply(j.joint.quaternion);
    if (rel.w < 0) { rel.x = -rel.x; rel.y = -rel.y; rel.z = -rel.z; rel.w = -rel.w; }
    return 2 * Math.atan2(rel.x * j.x.x + rel.y * j.x.y + rel.z * j.x.z, rel.w); };
  const add = (j, axis, angle) => {
    if (!angle) return;
    if (!j.clip && !j.touched) { j.joint.quaternion.copy(j.rest); j.touched = true; } // unanimated joints start from rest
    j.joint.quaternion.multiply(step.setFromAxisAngle(j[axis], angle));
  };
  let weight = 0, meanL = 0, meanR = 0, amp = .2, prevF = 0, swing = 0, peakL = .3, peakR = .3, frames = 0, armF = 0;
  return {
    ready: true,
    apply(dt, phase) {
      if (!(dt > 0)) return;
      const moving = phase !== 'idle' && phase !== 'settle';
      weight += ((moving ? 1 : 0) - weight) * (1 - Math.exp(-dt / .22));
      for (const j of Object.values(J)) j.touched = false;
      if (phase === 'idle') {
        if (!moving) for (const name of ['Pelvis', 'Head']) { const j = J[name]; if (j && !j.clip && j.dirty) { j.joint.quaternion.copy(j.rest); j.dirty = false; } }
        return;
      }
      // relaxed arms at full strength whenever a clip holds the body, written exactly as the idle layer holds them
      // (the soft bend, then the turn in, in that order) so standing and walking hand over without a pop
      add(J.UpperArm_L, 'x', relax.forward || 0); add(J.UpperArm_R, 'x', relax.forward || 0);
      add(J.Forearm_L, 'x', relax.elbow || 0); add(J.Forearm_R, 'x', relax.elbow || 0);
      add(J.UpperArm_L, 'z', relax.L || 0); add(J.UpperArm_R, 'z', relax.R || 0);
      add(J.Forearm_L, 'z', relax.foreL || 0); add(J.Forearm_R, 'z', relax.foreR || 0);
      if (weight < .002) return;
      frames++;
      // where the legs are in the stride, from the clip itself (forward swing is a negative pitch)
      const pL = pitch(J.Thigh_L), pR = pitch(J.Thigh_R), k = 1 - Math.exp(-dt / 1.2);
      meanL += (pL - meanL) * k; meanR += (pR - meanR) * k;
      const f = ((pR - meanR) - (pL - meanL)) / 2;                       // > 0 while the left leg is forward
      amp = Math.max(.05, amp + (Math.abs(f) - amp) * (1 - Math.exp(-dt / 1.5)));
      const df = (f - prevF) / dt; prevF = f;
      swing += (Math.tanh(df * 4) - swing) * (1 - Math.exp(-dt / .06));  // > 0 while the left leg swings through
      const mid = 1 - Math.min(1, Math.abs(f) / (amp * 1.5));           // 1 at mid-stance, 0 at full stride
      const w = weight;
      // knees bend alike: each scaled toward the mean of the two
      const cL = pitch(J.Calf_L), cR = pitch(J.Calf_R), decay = Math.exp(-dt / 1.6);
      peakL = Math.max(Math.abs(cL), peakL * decay); peakR = Math.max(Math.abs(cR), peakR * decay);
      if (frames > 20) { const target = (peakL + peakR) / 2;
        add(J.Calf_L, 'x', (target / peakL - 1) * cL * w); add(J.Calf_R, 'x', (target / peakR - 1) * cR * w); }
      // hips turn into the stride, legs keep their line, chest turns the other way, head looks ahead
      const hipYaw = -side * GAIN.hipYaw * f * w, chestYaw = side * GAIN.chestYaw * f * w;
      const drop = -side * GAIN.hipDrop * swing * mid * w;
      add(J.Pelvis, 'y', hipYaw); add(J.Pelvis, 'z', drop); J.Pelvis.dirty = true;
      add(J.Thigh_L, 'y', -hipYaw); add(J.Thigh_R, 'y', -hipYaw);
      add(J.Thigh_L, 'z', -drop); add(J.Thigh_R, 'z', -drop);
      add(J.Spine, 'y', -hipYaw * .5); add(J.Spine, 'z', -drop * .7);
      add(J.Chest, 'y', -hipYaw * .5 + chestYaw); add(J.Chest, 'z', -drop * .3);
      if (J.Head) { add(J.Head, 'y', -chestYaw * .8); J.Head.dirty = true; }
      // arms swing against the legs like pendulums: a beat behind the legs (follow-through), elbows bending more
      // on the forward swing
      armF += (f - armF) * (1 - Math.exp(-dt / .07));
      const armL = GAIN.arm * armF * w, armR = -GAIN.arm * armF * w;
      add(J.UpperArm_L, 'x', armL); add(J.UpperArm_R, 'x', armR);
      add(J.Forearm_L, 'x', -(GAIN.elbow + GAIN.forwardElbow * Math.max(0, -armL)) * w);
      add(J.Forearm_R, 'x', -(GAIN.elbow + GAIN.forwardElbow * Math.max(0, -armR)) * w);
    },
    snapshot: () => ({schema: 'staar-guardian-gait-v1', ready: true, weight: +weight.toFixed(3), strideAmplitude: +amp.toFixed(3),
      kneePeaks: [+(peakL / DEG).toFixed(1), +(peakR / DEG).toFixed(1)], leftSide: side, armRelaxDeg: [relax.L, relax.R, relax.foreL, relax.foreR].map(v => +((v || 0) / DEG).toFixed(1)), faceDriven: false}),
  };
}
