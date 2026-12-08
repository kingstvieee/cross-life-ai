import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const WORLD_KEYS = [
  'home-residence','work-command','creativity-dream','wellbeing-health',
  'relationships-realm','relationships-singles','events-village','style-closet',
  'staarverse-universe','staarsonic-studio','diggitstaar-workstation',
];

test('Build 127 stages all eleven room variants and the exact winged Guardian', async () => {
  const [stage, types, stub, nativeScene, webScene, worlds, builder, yaml, ignore] = await Promise.all([
    read('../scripts/stage-build127-private-assets.mjs'),
    read('../src/build127-assets.types.ts'),
    read('../src/build127-assets.ts'),
    read('../components/staarwardd/world-scene.tsx'),
    read('../components/staarwardd/world-scene.web.tsx'),
    read('../scene-src/worlds.js'),
    read('../scene-src/build.mjs'),
    read('../../codemagic.yaml'),
    read('../../.gitignore'),
  ]);
  for (const key of WORLD_KEYS) assert.ok(stage.includes(`'${key}'`), `missing ${key}`);
  for (const marker of [
    'guardian-b255-winged',
    '15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa',
    'internal_locked_design_review_not_certified',
  ]) assert.ok(stage.includes(marker), `missing ${marker}`);
  assert.match(types, /productionApproved: false/);
  assert.match(types, /build127Review: true/);
  assert.match(stub, /return null/);
  const ipaVerifier = await read('../scripts/verify-build127-ipa-assets.py');
  const nativeReviewMarker = 'staar-build127-native-review-enabled-v1';
  assert.match(nativeScene, /EXPO_PUBLIC_BUILD127_LOCKED_REVIEW === '1'\s+\? 'staar-build127-native-review-enabled-v1'/);
  assert.match(nativeScene, /const scope = build127Enabled \? `\$\{build127ReviewScope\}_` : ''/);
  assert.ok(ipaVerifier.includes(`b"${nativeReviewMarker}"`));
  assert.match(nativeScene, /PREPARING LOCKED 3D ROOM/);
  assert.doesNotMatch(webScene, /build127-assets\.ios|EXPO_PUBLIC_BUILD127_LOCKED_REVIEW/);
  assert.match(worlds, /staar-build127-world-review-v1/);
  assert.match(worlds, /staar-build127-guardian-review-v1/);
  assert.match(worlds, /if\(!readOnly\)clickable\.push/);
  assert.match(builder, /window\.STAAR_BUILD127_WORLD_ASSET/);
  assert.match(builder, /JSON\.stringify\(readOnly\?null:build127Guardian\)/);
  assert.match(ignore, /build127-private/);
  assert.match(ignore, /build127-assets\.ios\.ts/);
  assert.match(yaml, /15BW4VZoEQPZdvMnMecZwx8AYjvTAPB-8/);
  assert.match(yaml, /1ef04d1a3837d7eaad680378ebcca3216b34b1de476c6d29e61c77dfd20b3aa5/);
  assert.match(yaml, /verify-build127-ipa-assets\.py/);
  assert.doesNotMatch(yaml, /STAAR_B255_REVIEW_DRIVE_ID/);
  assert.match(yaml, /source=frontend\/scene-src\/assets\/build127-private\/assets\/guardian\/guardian-b255-winged\.glb/);
  assert.match(yaml, /cp \"\$source\" \"\$target\"/);
  assert.match(yaml, /15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa/);
  assert.ok(yaml.indexOf('Stage exact Build 127 private rooms and Guardian') < yaml.indexOf('Stage exact winged model from verified Build 127 package'));
  assert.ok(yaml.indexOf('Stage exact winged model from verified Build 127 package') < yaml.indexOf('Stage exact certified Work assets'));
  assert.match(yaml, /STAAR_WORK_ASSET_KEY/);
  assert.match(yaml, /private-encrypted\/work-command-architecture\.glb\.enc/);
  assert.match(yaml, /private-encrypted\/work-command-collision\.glb\.enc/);
  assert.match(yaml, /e39f0ebed46c6cbc1523bc2fdd99cc542f866033badc18fb8e048b333d1ab258/);
  assert.match(yaml, /e9e009932675a1e4f4b95942ae69bbd89c0f41a7f5191135c51bce187b400667/);
  assert.doesNotMatch(yaml, /STAAR_WORK_ARCHITECTURE_DRIVE_ID|STAAR_WORK_COLLISION_DRIVE_ID/);
});

test('guest keeps the full room payload but never receives the private Guardian payload', async () => {
  const builder = await read('../scene-src/build.mjs');
  assert.match(builder, /const source\s*=\s*readOnly\s*\?\s*publicSceneHtml\(html\)\s*:\s*html/);
  assert.match(builder, /window\.STAAR_BUILD127_WORLD_ASSET='\+JSON\.stringify\(build127World\)/);
  assert.match(builder, /window\.STAAR_BUILD127_GUARDIAN='\+JSON\.stringify\(readOnly\?null:build127Guardian\)/);
  const worlds = await read('../scene-src/worlds.js');
  assert.match(worlds, /const roomGuardian = world !== 'hub' && !readOnly/);
  assert.match(worlds, /if\(!readOnly\)clickable\.push/);
});

test('signed workflow is an internal review build, not a false certification claim', async () => {
  const yaml = await read('../../codemagic.yaml');
  assert.match(yaml, /integrated locked-room TestFlight review/);
  assert.match(yaml, /physical and founder certification remain separate/);
  assert.match(yaml, /testFlightInternalTestingOnly": true/);
  assert.match(yaml, /submit_to_testflight: false/);
  assert.doesNotMatch(yaml, /submit_to_testflight: true/);
});

test('signed iOS Work readiness requires the loaded collision route and keeps conversation in the room', async () => {
  const [builder, worlds, dock] = await Promise.all([
    read('../scene-src/build.mjs'),
    read('../scene-src/worlds.js'),
    read('../components/staarwardd/guardian-voice-dock.tsx'),
  ]);
  assert.match(builder, /nativeSignedWork&&world==='work'\?signedWorkAsset:null/);
  assert.match(builder, /localWingedGuardian=nativeBuild127 \? null/);
  assert.match(worlds, /if\(signedWorkRoom && !enabled\)\{importFailed\('work-collision'\);return;\}/);
  assert.match(worlds, /!firstFrameReady && \(!signedWorkRoom \|\| signedWorkReady\)/);
  assert.match(worlds, /workLandingNavigation\.groundIndex\.supportAt/);
  assert.match(dock, /pathname === '\/environment' \? route\.world/);
  assert.match(dock, /<GuardianConversation [^\n]*\{\.\.\.context\.active\} embedded/);
  assert.doesNotMatch(dock, /router\.push\(microphoneRoute\)/);
});

test('signed archive retains exact interior evidence and embedded chat retains its accounting key', async () => {
  const [yaml, route, conversation] = await Promise.all([
    read('../../codemagic.yaml'),
    read('../app/chat.tsx'),
    read('../components/staarwardd/guardian-conversation.tsx'),
  ]);
  assert.ok(yaml.includes('verify-locked-interior-ipa.py "$ipa" > "$room_proof"'));
  assert.ok(yaml.includes('cat "$room_proof" >> "$CM_BUILD_DIR/staar-private-archive-proof/receipt.txt"'));
  assert.ok(route.includes('<GuardianConversation'));
  assert.ok(conversation.includes("headers: { 'Idempotency-Key': turnKey }"));
  assert.ok(conversation.includes('(retry && accountingKey.current)'));
  assert.ok(conversation.includes('chat_request_already_claimed'));
});
