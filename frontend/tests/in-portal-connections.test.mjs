import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const scene = read('../app/environment.tsx');
const panel = read('../components/staarwardd/portal-connections.tsx');

test('portal setup opens above the existing room and both back actions close only setup', () => {
  assert.doesNotMatch(scene, /router\.(push|replace)\(.*\/connections/);
  assert.match(scene, /value === 'connections'\) \{ openSetup\(\)/);
  assert.match(scene, /onRequestClose=\{closeSetup\}/);
  assert.match(scene, /<PortalConnections world=\{world\} onClose=\{closeSetup\}/);
  assert.match(scene, /<\/ScrollView>\s*\{setupOverlay\}/);
  assert.match(scene, /<WorldScene [^\n]+\n\s*\{setupOverlay\}/);
});

test('the shared setup retains real connection components and clears on account changes', () => {
  assert.match(scene, /setupFor\?\.owner === owner && setupFor\.world === world/);
  assert.match(scene, /\[closeSetup, owner, world, variant\]/);
  assert.match(panel, /!user\.is_demo/);
  assert.match(panel, /<ConnectionPanel key=\{ownerKey/);
  assert.match(panel, /<HomeConnection/);
  assert.match(panel, /<ProviderConnections/);
  assert.match(panel, /<CanvaConnection/);
  assert.match(read('../app/connections.tsx'), /<PortalConnections world=\{world\}/);
});

import { companionForSetup } from '../src/onboarding-companion.ts';
test('first setup enters with Atlas by default, without silently replacing an existing choice', () => {
  assert.equal(companionForSetup(undefined), 'atlas');
  assert.equal(companionForSetup('guardian', false), 'atlas');
  assert.equal(companionForSetup('atlas', true), 'atlas');
  assert.equal(companionForSetup('kaia', false), 'kaia');
  assert.equal(companionForSetup('guardian', true), 'guardian');
  const onboarding = read('../app/onboarding.tsx');
  assert.match(onboarding, /step === 2\) \{\s*if \(saving\)/);
  assert.match(onboarding, /companion: companionForSetup\(/);
  assert.match(onboarding, /router\.replace\('\/hub'\)/);
  assert.doesNotMatch(onboarding, /Choose your companion|Preview .*voice|speakCompanion/);
});
