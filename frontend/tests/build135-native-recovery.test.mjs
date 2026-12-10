import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
test('native and browser context creation both retry once on a fresh canvas', () => {
  const src = read('../scene-src/worlds.js');
  const block = src.slice(src.indexOf('let renderer;'), src.indexOf('if (renderer) {'));
  assert.match(block, /canvas\.cloneNode\(false\)/);
  assert.match(block, /antialias: false, powerPreference: 'default'/);
  assert.doesNotMatch(block, /if \(browserRuntime\)/);
  assert.match(block, /report\('unavailable'/);
});
test('native locked-room asset loading precedes WebView and renderer watchdog', () => {
  const src = read('../components/staarwardd/world-scene.tsx');
  assert.match(src, /if \(build127Enabled && !build127State\.resolved\) return;\s*const watchdog/);
  assert.match(src, /\{\(!build127Enabled \|\| build127State\.resolved\) \? <WebView/);
  assert.match(src, /sceneReady\.current = false;\s*setLoadFailed\(false\)/);
  assert.match(src, /message\.session !== session/);
});

test('all signed native rooms can receive consent-gated synchronized greetings', () => {
  const env = read('../app/environment.tsx');
  assert.match(env, /const showScene = debugScene \|\| signedWork \|\| signedLockedRoom/);
  assert.match(env, /if \(world === 'hub' \|\| !arrived \|\| !rigReady/);
  assert.match(env, /!consent\?\.greetings \|\| consent\.privateMode \|\| consent\.speechQuiet/);
  assert.match(env, /!audio\.master \|\| !audio\.voice/);
  assert.match(env, /'guardian-synchronized'/);
  assert.match(env, /variant === 'singles' \? 'Singles Lounge'/);
  for (const name of ['world-scene.tsx','world-scene.web.tsx']) {
    const host = read('../components/staarwardd/'+name);
    assert.match(host, /if \(world !== 'hub' &&[^\n]*staar-scene-v1/);
    assert.match(host, /guardian-arrived[^\n]*onGuardianArrival/);
    assert.match(host, /guardian-unavailable[^\n]*onGuardianUnavailable/);
  }
});
