import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const V2_SHA = 'd57d05c0bef7322a4e2fa786664d8a9c8ab0161985039d42aa02ecccf254f491';

test('Guardian v2 is stored locked in the public repository and only its encrypted copy is committed', async () => {
  const locked = await readFile(new URL('../../private-encrypted/guardian-v2-pearl-gold.glb.enc', import.meta.url));
  assert.equal(locked.subarray(0, 8).toString('latin1'), 'Salted__');
  assert.ok(!locked.includes(Buffer.from('STAAR_Guardian_V2')), 'plaintext model markers must not be readable');
  assert.match(await read('../../.gitignore'), /^\/frontend\/scene-src\/assets\/guardian-v2\/$/m);
});

test('Codemagic unlocks Guardian v2 before the Build 127 package is staged, and only with its key', async () => {
  const yaml = await read('../../codemagic.yaml');
  const unlock = yaml.indexOf('Unlock Guardian v2 pearl-gold when its key is configured');
  const stage = yaml.indexOf('Stage exact Build 127 private rooms and Guardian');
  assert.ok(unlock > 0 && unlock < stage);
  const step = yaml.slice(unlock, stage);
  assert.match(step, /if \[ -z "\$\{STAAR_GUARDIAN_V2_KEY:-\}" \]; then[\s\S]*exit 0/);
  assert.match(step, /-pass env:STAAR_GUARDIAN_V2_KEY/);
  assert.ok(step.includes(`${V2_SHA}  $target`));
});

test('the Build 127 staging hands the scene Guardian v2 only when the exact file is present', async () => {
  const stage = await read('../scripts/stage-build127-private-assets.mjs');
  assert.ok(stage.includes(`const GUARDIAN_V2_SHA = '${V2_SHA}';`));
  assert.match(stage, /if \(v2Bytes\.length !== GUARDIAN_V2_BYTES \|\| createHash\('sha256'\)\.update\(v2Bytes\)\.digest\('hex'\) !== GUARDIAN_V2_SHA\)/);
  assert.match(stage, /readAsset\('guardian-v2-pearl-gold','staar-build127-guardian-review-v1'\)[^`]*wingless: true/);
  assert.match(stage, /readAsset\('guardian-b255-winged','staar-build127-guardian-review-v1'\)/);
});

test('the scene accepts Guardian v2 only with its exact hash, and still skips the wing pose and speaking-face check', async () => {
  const scene = await read('../scene-src/worlds.js');
  assert.ok(scene.includes(`window.STAAR_BUILD127_GUARDIAN?.key==='guardian-v2-pearl-gold' && window.STAAR_BUILD127_GUARDIAN?.wingless===true &&`));
  assert.ok(scene.includes(`window.STAAR_BUILD127_GUARDIAN?.modelSha256==='${V2_SHA}'`));
  assert.match(scene, /wingPose=wingedQa\.wingless===true\?null:createPrivateWingPose/);
  assert.match(scene, /wingedQa\.wingless===true&&\(wingedQa\.localOnly===true\|\|wingedQa\.key==='guardian-v2-pearl-gold'\)/);
  assert.match(scene, /window\.STAAR_BUILD127_GUARDIAN\?\.productionApproved===false/);
});

// B274: build 132 unlocked Guardian v2 but staged the old winged Guardian, because the script looked for v2 relative
// to the directory Codemagic runs it from. The path is now found from the script itself, passed explicitly by the
// build, and the build fails if v2 was unlocked but not staged.
test('B274 the staged Guardian v2 is found wherever the build runs the script from', async () => {
  const { readFile } = await import('node:fs/promises');
  const script = await readFile(new URL('../scripts/stage-build127-private-assets.mjs', import.meta.url), 'utf8');
  assert.match(script, /fileURLToPath\(new URL\('\.\.\/scene-src\/assets\/guardian-v2\/guardian-v2-pearl-gold\.glb', import\.meta\.url\)\)/);
  assert.doesNotMatch(script, /path\.resolve\(process\.argv\[4\] \|\| 'scene-src/);
  const yaml = await readFile(new URL('../../codemagic.yaml', import.meta.url), 'utf8');
  assert.match(yaml, /frontend\/src\/build127-assets\.ios\.ts +frontend\/scene-src\/assets\/guardian-v2\/guardian-v2-pearl-gold\.glb/);
  assert.match(yaml, /Guardian v2 was unlocked but not staged/);
});
