import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('guest portal selection opens the full local 3D world while private tools stay locked', () => {
  const hub = read('../components/staarwardd/world-hub.tsx');
  const guest = hub.slice(hub.indexOf('function GuestPortalExplorer'), hub.indexOf('export function WorldHub'));
  assert.match(guest, /<WorldScene world=\{world\.id\} embedded readOnly/);
  assert.doesNotMatch(guest, /<Image source=\{lockedPortalArtwork\[world\.id\]\}/);
  assert.match(guest, /Full guest portal/);
  assert.match(hub, /if \(onSignIn\) \{ setInspectedPortal\(target\); return; \}/);
  assert.match(hub, /onThreeDimensionalPortalAction[\s\S]*openPortal\(action\.slice\('world:'\.length\)\)/);
  assert.match(hub, /onPress=\{\(\) => openPortal\(world\.id\)\}/);
  assert.match(hub, /Sign in for tools/);
});
test('public guest renderer neither sends tool events nor receives Guardian/world model data', () => {
  const builder = read('../scene-src/build.mjs');
  const renderer = read('../scene-src/worlds.js');
  assert.match(builder, /readOnly \? publicSceneHtml\(html\) : html/);
  assert.match(builder, /window\.STAAR_APPROVED_WORLD_ASSETS=\$\{worldData\};\/\*STAAR_PROTECTED_SCENE_START\*\//);
  assert.match(builder, /\/\*STAAR_PROTECTED_SCENE_START\*\//);
  assert.match(renderer, /readOnly && type !== 'ready' && type !== 'unavailable'/);
  assert.match(renderer, /if\(world==='hub'(\|\|readOnly)?\)return/);
  assert.match(renderer, /if\(!readOnly\)clickable\.push/);
  for (const platform of ['world-scene.tsx','world-scene.web.tsx']) {
    const host = read('../components/staarwardd/'+platform);
    assert.match(host, /if \(readOnly\) return;[\s\S]*sceneAction\(/);
    assert.match(host, /if\s*\(readOnly\)\s*return;[\s\S]*pushGuardianFrame/);
  }
});

test('a genuine tap on any visible ring card requests entry immediately', () => {
  const renderer = read('../scene-src/worlds.js');
  const tap = renderer.slice(renderer.indexOf('function tap(x, y)'), renderer.indexOf('// Touch: one finger'));
  function tapRing(target, { intro = false, ignite = 1 } = {}) {
    const entries = [];
    const state = { intro, pulse: 0 };
    let interactions = 0;
    runInNewContext(`${tap}\ntap(10, 20);`, {
      st: state,
      hubPortals: worldIds.map(() => ({ ignite })),
      pick: (x, y) => {
        assert.deepEqual([x, y], [10, 20]);
        return target;
      },
      skipIntro: () => { state.intro = false; },
      draw: () => {},
      ui: { interacted: () => { interactions += 1; } },
      enter: index => entries.push(index),
    });
    return { entries, interactions, pulse: state.pulse };
  }
  for (const [index, id] of worldIds.entries()) {
    const expected = { entries: [index], interactions: 1, pulse: 0 };
    assert.deepEqual(tapRing(index), expected, id);
    assert.deepEqual(tapRing(index, { intro: true, ignite: 0.25 }), expected, id);
  }
  const noEntry = { entries: [], interactions: 0, pulse: 0 };
  assert.deepEqual(tapRing(null), noEntry);
  assert.deepEqual(tapRing(0, { intro: true, ignite: 0.24 }), noEntry);
  assert.deepEqual(tapRing('stage'), { ...noEntry, pulse: 1 });
  // B255 regression fix: the pick sees what the eye sees. The old invisible 3.9-high column over the pedestal
  // swallowed taps on the visible part of the card behind the Guardian (and above an empty pedestal).
  const pick = renderer.slice(renderer.indexOf('function pickNdc(x, y)'), renderer.indexOf('function pick(clientX, clientY)'));
  assert.match(pick, /ray\.intersectObjects\(hubProxies, false\)\[0\]/);
  assert.match(pick, /if \(hubStage\.guardian\) solids\.push\(hubStage\.guardian\)/);
  assert.match(pick, /front\.distance < card\.distance/);
  assert.doesNotMatch(renderer, /CylinderGeometry\(1\.05, 1\.05, 3\.9/);
  assert.match(renderer, /new T\.CylinderGeometry\(2\.25, 2\.25, HUB_STAGE_TOP \+ \.05, 24\)/);
});

test('a genuine ring tap opens visible cards without letting intro reveal retarget the tap', () => {
  const renderer = read('../scene-src/worlds.js');
  const start = renderer.indexOf('function tap(x, y)');
  const end = renderer.indexOf('// Touch: one finger', start);
  assert.ok(start >= 0 && end > start, 'real ring tap handler was located');
  const source = renderer.slice(start, end);
  const drive = ({target, intro, ignite = 0, focus = 0}) => {
    const trace = [];
    const st = {intro, focus, pulse: 0};
    const env = {
      st, hubPortals: [{ignite}, {ignite}],
      pick: (x, y) => { trace.push(['pick', x, y, st.intro]); return target; },
      skipIntro: () => { trace.push(['skip']); st.intro = false; },
      draw: () => trace.push(['draw']),
      ui: { interacted: () => trace.push(['interacted']) },
      enter: index => trace.push(['enter', index]),
    };
    runInNewContext(source + '\ntap(20, 30);', env);
    return {trace, pulse: st.pulse};
  };
  const entry = idx => [['interacted'], ['enter', idx]];
  const inspect = (data, result, pulse = 0) => assert.deepEqual(drive(data), {
    trace: [['pick', 20, 30, data.intro], ['skip'], ['draw'], ...result], pulse,
  });
  inspect({target: 0, intro: true, ignite: .25}, entry(0));
  inspect({target: 1, intro: false}, entry(1));
  inspect({target: 1, intro: true, ignite: .249}, []);
  inspect({target: null, intro: true}, []);
  inspect({target: 'stage', intro: true}, [['draw']], 1);
  // B255: visible geometry must determine occlusion.
  const pick = renderer.slice(renderer.indexOf('function pickNdc(x, y)'), renderer.indexOf('function pick(clientX, clientY)'));
  assert.match(pick, /ray\.intersectObjects\(hubProxies, false\)\[0\]/);
  assert.match(pick, /if \(hubStage\.guardian\) solids\.push\(hubStage\.guardian\)/);
  assert.match(pick, /front\.distance < card\.distance/);
  assert.doesNotMatch(renderer, /CylinderGeometry\(1\.05, 1\.05, 3\.9/);
});

import { portalDestination, sceneAction } from '../src/scene-events.ts';
import { worldIds } from '../scene-src/navigation.js';

test('pending guest sign-in accepts only ten local destinations and only mounts after complete onboarding', () => {
  for (const id of worldIds) {
    assert.equal(portalDestination(id), id);
    assert.equal(sceneAction({source:'staar-scene-v1',world:'hub',type:'select',action:'world:'+id}, 'hub'), 'world:'+id);
  }
  for (const input of ['hub', 'https://example.com', 'guardian-tools', 'Work', 'create:lead', 'work?access=1', 'work/../guardian-tools', {}, undefined]) {
    assert.equal(portalDestination(input), null);
  }
  const boundary = read('../components/staarwardd/access-boundary.tsx');
  assert.match(boundary, /user && !user\.is_demo[\s\S]*user\.onboarding_complete\s*\? <>{children}<ResumeGuestPortal/);
  assert.match(boundary, /if \(!navigation\?\.key\) return;[\s\S]*pending\.current = null;\s*router\.push\(\{ pathname: '\/environment', params: \{ world \}/);
  assert.match(boundary, /const closeSignIn = \(\) => \{\s*pending\.current|const closeSignIn = \(\) => \{\s*pendingGuestPortal\.current = null/);
});

 test('web sign-in replaces the guest renderer instead of depending on a modal overlay', () => {
  const boundary = read('../components/staarwardd/access-boundary.tsx');
  assert.match(boundary, /Platform.OS === 'web' && showSignIn[\s\S]*? <SignInScreen[\s\S]*?: <WorldHub onSignIn=\{openSignIn\}/);
  assert.match(boundary, /<Modal visible=\{Platform.OS !== 'web' && showSignIn\}/);
});
