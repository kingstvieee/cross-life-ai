import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const worlds = read('../scene-src/worlds.js');

test('approved-only entry waits for the first drawn frame containing the exact imported room', () => {
  const start = worlds.indexOf('if(!firstFrameReady && (!approvedRoomOnly || mountedApprovedRoom))');
  assert.ok(start > 0);
  const body = worlds.slice(start, worlds.indexOf('// Reduce Motion renders', start));
  function frame(approvedRoomOnly, mountedApprovedRoom) {
    const messages = [];
    const context = { approvedRoomOnly, mountedApprovedRoom, firstFrameReady: false, scene: { children: [] }, report: (...message) => messages.push(message) };
    runInNewContext(body + body, context);
    return JSON.parse(JSON.stringify(messages));
  }
  const model = { worldKey: 'style-closet', modelSha256: 'a'.repeat(64) };
  assert.deepEqual(frame(true, null), []);
  assert.deepEqual(frame(true, model), [['ready', { geometry: true, objects: 0, ...model }]]);
  assert.equal(frame(false, null).length, 1);
});

test('ordinary authenticated portal entry permits the approved room but never activates the blockout', () => {
  const portal = read('../app/environment.tsx');
  assert.match(portal, /owner !== null && hasPackagedPortalRooms && failedRoom !== roomKey/);
  assert.match(portal, /approvedRoomOnly lockedRoomArtwork=\{selectedArtwork\?\.payload\} onSceneUnavailable=\{onRoomUnavailable\}/);
  assert.match(portal, /interactive room couldn’t load\. Portal tools are still below/);
  assert.match(worlds, /if \(!approvedRoomOnly\) \(\{hub,home,work/);
  assert.match(worlds, /qaWorld=!approvedRoomOnly&&worldQaEnabled/);
  assert.match(worlds, /if\(!asset\?\.glbBase64\)\{reportRoomImportFailure\(\);return;\}/);
});

test('the selected room admits a single authored landing marker and preserves Reduce Motion', () => {
  const portal = read('../app/environment.tsx');
  assert.match(portal, /AccessibilityInfo\.isReduceMotionEnabled/);
  assert.match(portal, /reduceGuardianMotion=\{reduceMotion !== false\}/);
  assert.match(worlds, /node\.userData\.staarGuardianAnchor === true && !node\.isMesh/);
  assert.match(worlds, /anchors\.length === 1/);
  assert.match(worlds, /every\(Number\.isFinite\)\) approvedArmoredGuardian\(position\)/);
});

test('portal flight dispatches once after the approach, while accessible and reduced-motion entry stays immediate', () => {
  const start = worlds.indexOf('    const portalFlightTarget = new T.Vector3()');
  const end = worlds.indexOf('    const skipIntro', start);
  const body = worlds.slice(start, end);
  class Vec {
    constructor(){ this.set(0,0,0); }
    set(x,y,z){ Object.assign(this, { x,y,z }); return this; }
    copy(v){ return this.set(v.x,v.y,v.z); }
    multiplyScalar(k){ return this.set(this.x*k,this.y*k,this.z*k); }
  }
  const run = (allowFlight, reduced) => {
    const flight = { position: new Vec(), rotation: new Vec(), parent: { worldToLocal: v => v }, visible: true };
    const events = [], animated = [];
    const ctx = { T: { Vector3: Vec }, animated, reduced, readOnly: false, performance: { now: () => 1000 },
      st: { lastEnter: -Infinity }, draw: () => {}, hubGuardianFlight: { flight, active: false },
      hubPortals: [{ id: 'work', lifted: { getWorldPosition: v => v.set(3,4,5) } }],
      hubPortalDeparting: false, guardianFlightDistance: t => t, report: (kind, detail) => events.push([kind, detail.action]),
      allowFlight };
    runInNewContext(body + '\nenter(0, allowFlight);', ctx);
    const immediate = events.length;
    for (const time of [0, .24, .48, .6, .75]) animated[0](time);
    return { immediate, events, reset: flight.position.x };
  };
  assert.deepEqual(run(true,false), { immediate: 0, events: [['select','world:work']], reset: 0 });
  assert.equal(run(true,true).immediate, 1);
  assert.equal(run(false,false).immediate, 1);
});
