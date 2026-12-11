import {Quaternion, Vector3} from 'three';

/** Procedural breathing and idle weight shift for the Guardian's body joints.
 *
 * The B250 model ships walk/run clips but no idle or breathing clip, so a
 * standing Guardian would otherwise be frozen. This adds a slow breath (chest,
 * spine, shoulders, forearms) and a gentle weight shift (pelvis, spine).
 *
 * It never touches the head, neck, jaw or any facial morph target. Joint axes
 * are taken in the given character frame, so the motion is identical however
 * the stage mount is turned. It writes absolute rest x offset rotations, so it
 * stops writing at once while `busy()` reports that clips or the flight pose
 * own the joints, and blends back in from rest afterwards.
 */
const RIG = 'B230_QA_Joint_';
// [breath pitch, breath roll, sway roll] in radians at full weight.
// Sized to read at hub distance (the Guardian is ~40% of the screen height).
const PROFILE = Object.freeze({
  Pelvis: [0, 0, .02],
  Spine: [.012, 0, -.012],
  Chest: [.03, 0, -.008],
  UpperArm_L: [0, .04, 0],
  UpperArm_R: [0, -.04, 0],
  Forearm_L: [.02, 0, 0],
  Forearm_R: [.02, 0, 0],
});
const BREATHS_PER_SECOND = .23; // about 14 breaths a minute
const SWAY_PER_SECOND = .085;
// B278 living arms: they hang softly bent (the rest bend comes with `relax`, see armRelax) and are never still. Each
// arm swings like a pendulum a beat behind his weight shift, and drifts on its own slow rhythm, so the two never
// move as a mirror image. [pitch, roll] in radians at full weight.
const ARM_LIFE = Object.freeze({follow: [.032, .01], drift: [.02, .012], foreFollow: .55, wrist: .5});
const DRIFT_PER_SECOND = {L: .047, R: .061};

export function createGuardianIdle(root, frame, {reducedMotion = false, busy = () => false, relax = null} = {}) {
  const joints = [], wrists = [];
  const step = new Quaternion(), frameInverse = new Quaternion(), world = new Quaternion();
  if (root && frame) {
    frame.updateWorldMatrix(true, true);
    frame.getWorldQuaternion(frameInverse).invert();
    for (const [name, [pitch, roll, sway]] of Object.entries(PROFILE)) {
      const joint = root.getObjectByName(RIG + name);
      if (!joint) continue;
      // Joint orientation relative to the character frame, inverted: maps the
      // frame's right (X) and forward (Z) axes into the joint's local space.
      const inverse = frameInverse.clone().multiply(joint.getWorldQuaternion(world)).invert();
      // B269 relaxed arms: a constant turn toward the body (see armRelax), held while he stands
      const hold = !relax ? 0 : name.startsWith('UpperArm_') ? (relax[name.slice(-1)] || 0) : name.startsWith('Forearm_') ? (relax['fore' + name.slice(-1)] || 0) : 0;
      // the rest bend: upper arm a touch forward, elbow softly bent (held like `hold`, so walking hands over smoothly)
      const bend = !relax ? 0 : name.startsWith('UpperArm_') ? (relax.forward || 0) : name.startsWith('Forearm_') ? (relax.elbow || 0) : 0;
      const arm = /^(UpperArm|Forearm)_/.test(name) ? {side: name.slice(-1), fore: name.startsWith('Forearm_')} : null;
      joints.push({joint, rest: joint.quaternion.clone(), pitch, roll, sway, hold, bend, arm,
        pitchAxis: new Vector3(1, 0, 0).applyQuaternion(inverse).normalize(),
        rollAxis: new Vector3(0, 0, 1).applyQuaternion(inverse).normalize()});
    }
    // wrists curl in a little (optional joints: blended in with the idle weight)
    if (relax?.wrist) for (const side of ['L', 'R']) {
      const joint = root.getObjectByName(RIG + 'Hand_' + side);
      if (!joint) continue;
      const inverse = frameInverse.clone().multiply(joint.getWorldQuaternion(world)).invert();
      wrists.push({joint, rest: joint.quaternion.clone(), side, angle: relax.wrist,
        pitchAxis: new Vector3(1, 0, 0).applyQuaternion(inverse).normalize()});
    }
  }
  const ready = joints.length === Object.keys(PROFILE).length && !reducedMotion;
  // Reduce Motion: no breathing or swinging, but he still stands relaxed (a held pose, not motion)
  if (reducedMotion && relax) for (const j of joints) if (j.bend || j.hold)
    j.joint.quaternion.copy(j.rest).multiply(step.setFromAxisAngle(j.pitchAxis, j.bend)).multiply(step.setFromAxisAngle(j.rollAxis, j.hold));
  let time = 0, weight = 0, disposed = false;
  return {
    ready,
    update(seconds, visible = true) {
      if (!ready || disposed || !visible || !Number.isFinite(seconds) || seconds <= 0) return;
      if (busy()) { weight = 0; return; } // clips or the flight pose own the joints this frame
      const dt = Math.min(seconds, .1);
      time += dt;
      weight += (1 - weight) * (1 - Math.exp(-dt / .6));
      const breath = Math.sin(time * Math.PI * 2 * BREATHS_PER_SECOND);
      const sway = Math.sin(time * Math.PI * 2 * SWAY_PER_SECOND + 1.3);
      const swing = {}, drift = {};
      for (const side of ['L', 'R']) {
        // pendulum: follows the weight shift ~0.8 s late; drift: its own slow rhythm, different for each arm
        swing[side] = Math.sin(time * Math.PI * 2 * SWAY_PER_SECOND + 1.3 - .45 + (side === 'L' ? 0 : .35));
        drift[side] = Math.sin(time * Math.PI * 2 * DRIFT_PER_SECOND[side] + (side === 'L' ? .4 : 2.5));
      }
      for (const j of joints) {
        let lifePitch = 0, lifeRoll = 0;
        if (j.arm) {
          const k = j.arm.fore ? ARM_LIFE.foreFollow : 1, sw = swing[j.arm.side], dr = drift[j.arm.side];
          lifePitch = (ARM_LIFE.follow[0] * sw + ARM_LIFE.drift[0] * dr) * k;
          lifeRoll = j.arm.fore ? 0 : ARM_LIFE.follow[1] * sw + ARM_LIFE.drift[1] * Math.cos(time * 1.7 + (j.arm.side === 'L' ? 0 : 1.1));
        }
        j.joint.quaternion.copy(j.rest)
          .multiply(step.setFromAxisAngle(j.pitchAxis, (j.pitch * breath + lifePitch) * weight + j.bend))
          .multiply(step.setFromAxisAngle(j.rollAxis, (j.roll * breath + j.sway * sway + lifeRoll) * weight + j.hold));
      }
      for (const w of wrists)
        w.joint.quaternion.copy(w.rest).multiply(step.setFromAxisAngle(w.pitchAxis, (w.angle + ARM_LIFE.wrist * ARM_LIFE.drift[0] * drift[w.side]) * weight));
    },
    snapshot: () => ({schema: 'staar-guardian-procedural-idle-v1', ready, weight,
      facialTracksDriven: false, headDriven: false}),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const j of [...joints, ...wrists]) j.joint.quaternion.copy(j.rest);
    },
  };
}
