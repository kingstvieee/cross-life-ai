import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash, randomBytes} from 'node:crypto';
import {EXACT_ROOM_WORLDS, hasExactRoom, roomArtDataUrl} from '../lib/staarwardd/room-art.ts';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const bytesOf = p => readFile(new URL(p, import.meta.url));
const scene = await read('../scene-src/worlds.js');
const build = await read('../scene-src/build.mjs');
const STUDIO_SHA = 'd40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503', STUDIO_BYTES = 800886;
// the scene's own picture check, lifted out of the scene source and run here exactly as written
const checker = (() => {
  const from = scene.indexOf('  const ROOM_ART_SHA={'), to = scene.indexOf('  // Per room: the artwork\'s own pixel grid');
  assert.ok(from > 0 && to > from);
  return (art, reports = []) => new Function('window', 'report', 'atob', scene.slice(from, to) + ';return {roomArt,sha256Hex,artSize,ROOM_ART_SHA};')(
    {STAAR_ROOM_ART: art}, (type, data) => reports.push({type, ...data}), value => Buffer.from(value, 'base64').toString('latin1'));
})();

// B263: the studio master is private (owner decision, main 0a0ca51). The repository never holds it; byte checks run on the
// private local copy when STAAR_LOCAL_DIGGITSTAAR_MASTER names one.
const PRIVATE_STUDIO = process.env.STAAR_LOCAL_DIGGITSTAAR_MASTER;
const studioBytes = async () => PRIVATE_STUDIO ? readFile(PRIVATE_STUDIO) : null;
test('B260/B263 the DIGGITSTAAR studio master is never in the repository, and every pin agrees', async () => {
  await assert.rejects(bytesOf('../../approved-assets/diggitstaar-studio.jpeg'), {code: 'ENOENT'});
  const bytes = await studioBytes();
  if (bytes) { assert.equal(bytes.length, STUDIO_BYTES); assert.equal(createHash('sha256').update(bytes).digest('hex'), STUDIO_SHA); }
  assert.equal(checker(null).ROOM_ART_SHA.diggitstaar, STUDIO_SHA);
  assert.match(await read('../../scripts/stage-diggitstaar-internal-artwork.mjs'), new RegExp(`const expectedSha256 = '${STUDIO_SHA}';`));
  const verifier = await read('../scripts/verify-diggitstaar-ipa-asset.py');
  assert.match(verifier, new RegExp(`APPROVED_SHA256 = "${STUDIO_SHA}"`)); assert.match(verifier, /APPROVED_BYTES = 800886/);
  // both gates are back on the staging scripts: the signed lane and the owner's authorization
  for (const file of ['../../scripts/stage-diggitstaar-internal-artwork.mjs', '../../scripts/wait-for-diggitstaar-internal-artwork.mjs'])
    assert.match(await read(file), /STAAR_WINGED_SIGNED_INTERNAL_REVIEW !== '1' \|\| (process\.)?env\.STAAR_PRIVATE_PORTAL_ARTWORK_AUTHORIZED !== '1'/, file);
});

test('B260 the scene hashes the picture bytes itself (SHA-256) and reads their size from the file', async () => {
  const {sha256Hex, artSize} = checker(null);
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 4097]) {
    const data = randomBytes(length);
    assert.equal(sha256Hex(new Uint8Array(data)), createHash('sha256').update(data).digest('hex'), `length ${length}`);
  }
  assert.deepEqual(artSize(new Uint8Array(await bytesOf('../assets/images/staarwardd/locked/home.png'))), [1672, 941]);
  const studio = await studioBytes(); if (studio) assert.deepEqual(artSize(new Uint8Array(studio)), [1250, 703]);
  assert.deepEqual(artSize(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), [0, 0]);
});

test('B260 a room accepts only its own approved master; one changed byte, another room or another picture is refused', async () => {
  const home = await bytesOf('../assets/images/staarwardd/locked/home.png'), url = b => 'data:image/png;base64,' + b.toString('base64');
  const accepted = checker({room: 'home', dataUrl: url(home)}).roomArt('home');
  assert.deepEqual([accepted.room, accepted.width, accepted.height, accepted.sha256], ['home', 1672, 941, createHash('sha256').update(home).digest('hex')]);
  const changed = Buffer.from(home); changed[changed.length - 20] ^= 1;
  for (const [art, key, reason] of [
    [{room: 'home', dataUrl: url(changed)}, 'home', 'not-the-approved-master'],
    [{room: 'style', dataUrl: url(home)}, 'style', 'not-the-approved-master'],            // the residence picture offered as the Style room
    [{room: 'home', dataUrl: 'data:text/html;base64,' + home.toString('base64')}, 'home', 'not-a-picture'],
    [{room: 'home', dataUrl: url(home), sha256: checker(null).ROOM_ART_SHA.home, qaCopy: true}, 'style', null], // asked for a different room
    [{room: 'work', dataUrl: url(home)}, 'work', 'not-the-approved-master'],             // B272: Work accepts only its own master
  ]) {
    const reports = []; assert.equal(checker(art, reports).roomArt(key), null);
    assert.equal(reports[0]?.reason ?? null, reason);
  }
  // B272: the locked Work master is accepted as the Work room, at its own size
  const work = await bytesOf('../assets/images/staarwardd/locked/work.png'), workRoom = checker({room: 'work', dataUrl: url(work)}).roomArt('work');
  assert.deepEqual([workRoom.room, workRoom.width, workRoom.height, workRoom.sha256], ['work', 1671, 941, createHash('sha256').update(work).digest('hex')]);
  // a declared checksum on changed bytes is not believed
  assert.equal(checker({room: 'home', dataUrl: url(changed), sha256: checker(null).ROOM_ART_SHA.home}).roomArt('home'), null);
  const studio = await studioBytes();
  if (studio) assert.equal(checker({room: 'diggitstaar', dataUrl: 'data:image/jpeg;base64,' + studio.toString('base64')}).roomArt('diggitstaar').sha256, STUDIO_SHA);
});

test('B260/B261 the real room screen opens straight into the room, full screen: no development switch, no QA route', async () => {
  const screen = await read('../app/environment.tsx');
  const real = screen.slice(screen.indexOf("if (world !== 'hub' && !showScene) {"), screen.indexOf("if (!showScene) return <Redirect href=\"/hub\" />;"));
  assert.match(real, /const exact = hasExactRoom\(world, world === 'diggitstaar' \? privateStudio : true\);/);
  assert.doesNotMatch(real, /__DEV__|preview ===|STAAR_GUARDIAN_QA|qaMode|Full screen|roomOnly|toolsOnly/);
  // B261: a picture room is the whole screen at once; its tools and Guardian conversations are one tap away in a sheet
  const room = real.slice(real.indexOf('if (exact) return'), real.indexOf("return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>"));
  assert.match(room, /<RoomStage world=\{world\} variant=\{variant\} hero=\{hero\} onAction=\{action\} readOnly=\{!user\} exact label=\{label\} exitRequest=\{exitRequest\} onGuardianExitDone=\{finishLeave\} \/>/);
  assert.match(room, /<View style=\{\{ flex: 1, paddingBottom: GUARDIAN_DOCK_CLEARANCE \}\}>/);
  assert.match(room, /button\('Tools', \(\) => setToolsOpen\(true\), 'room-tools-open'\)/);
  assert.match(room, /button\('Back to the room', \(\) => setToolsOpen\(false\), 'room-tools-close'\)/);
  assert.match(room, /entry\.choices\.map\(\(choice, index\) => <View key=\{choice\}>\{button\(choice, \(\) => \{ setToolsOpen\(false\); action\('conversation:' \+ index\); \}\)\}<\/View>\)/);
  assert.match(room, /\{tools\}/); // the room's existing tools, unchanged, in the sheet
  const stage = await read('../components/staarwardd/room-stage.tsx');
  assert.match(stage, /style=\{exact \? styles\.full : styles\.frame\}/);
  assert.match(stage, /full: \{ flex: 1, backgroundColor: '#030713', overflow: 'hidden' \}/);
  assert.match(stage, /<Image accessibilityLabel=\{label\} source=\{hero\} contentFit="contain" contentPosition="top" style=\{StyleSheet\.absoluteFill\} \/>/); // the approved picture is always underneath
  assert.match(stage, /<WorldScene world=\{world\} variant=\{variant\} onAction=\{onAction\} embedded quietFallback readOnly=\{readOnly\} roomArt=\{art\}/);
  for (const file of ['../components/staarwardd/world-scene.tsx', '../components/staarwardd/world-scene.web.tsx']) {
    const component = await read(file);
    assert.match(component, /reduceGuardianMotion, readOnly, roomArt \?\? ''(?:, [^)]*)?\)/, file);
    assert.match(component, /\(guardianPresentation \|\| quietFallback\)/, file);
  }
  // the picture is read from the app's own bundle: a local file on the phone, same-origin static file on the web
  assert.match(await read('../components/staarwardd/room-art-loader.ts'), /new File\(asset\.localUri\)\.base64\(\)/);
  assert.match(await read('../components/staarwardd/room-art-loader.web.ts'), /new URL\(uri\)\.origin !== window\.location\.origin\) return null;/);
});

test('B260/B272 the rooms listed for the app are the rooms the scene can build; the hub keeps its own build', () => {
  const sceneRooms = [...scene.slice(scene.indexOf('  const EXACT_ROOMS={'), scene.indexOf('  function exactRoom(art,cfg,key){')).matchAll(/\n    '?([a-z-]+)'?:\{grid:/g)].map(m => m[1]);
  assert.deepEqual([...EXACT_ROOM_WORLDS].sort(), sceneRooms.filter(k => k !== 'relationships-singles').sort());
  assert.ok(sceneRooms.includes('relationships-singles'));
  assert.equal(hasExactRoom('work', true), true); assert.equal(hasExactRoom('hub', true), false); assert.equal(hasExactRoom('nope', true), false);
  assert.equal(hasExactRoom('style', false), true);
  assert.equal(hasExactRoom('diggitstaar', false), false); assert.equal(hasExactRoom('diggitstaar', true), true); // only where the studio master is staged
  assert.equal(roomArtDataUrl('iVBORw0KGgoAAAANSUhEUg=='), 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');
  assert.equal(roomArtDataUrl('/9j/4AAQSkZJRg=='), 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  for (const bad of ['R0lGODlhAQABAAAAACw=', 'PHNjcmlwdD4=', 'iVBORw0KGgo"<script>', '']) assert.equal(roomArtDataUrl(bad), null, bad);
});

test('B260 the app runtime hands the picture to the scene as data, and refuses anything that is not a picture', () => {
  assert.match(build, /readOnly:boolean=false,roomArt:string=''(?:,[^)]*)?\)\{/);
  assert.ok(build.includes(String.raw`if(roomArt&&!/^data:image\\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(roomArt))throw new Error('Invalid room picture');`));
  assert.match(build, /room:world==='relationships'&&variant==='singles'\?'relationships-singles':world,dataUrl:roomArt/);
  assert.match(build, /\.replace\('\/\*STAAR_WORLD_CONFIG\*\/',\(\)=>config\);/); // inserted as text, never as a replacement pattern
  // in a short frame (the upright phone's 16:9 room) the picture is not buried under the scene's own bars
  assert.ok(build.includes('@media (max-height:320px){body:not([data-room-layout]) footer,body:not([data-room-layout]) #title,body:not([data-room-layout]) [role="group"]{display:none!important}'));
});

test('B260 the room control register lists exactly what is tappable, with unique ids, and every action is one the app routes', async () => {
  const {roomControlRegistry} = await import('../scripts/room-control-registry.mjs');
  const {sceneAction} = await import('../src/scene-events.ts');
  const live = await roomControlRegistry(), saved = JSON.parse(await read('../../docs/release/b260-room-control-registry.json'));
  assert.deepEqual(saved, live, 'the saved register is out of date: run node scripts/room-control-registry.mjs --write');
  const ids = live.rooms.flatMap(r => [...r.picturedControls, ...r.barControls].map(c => c.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(live.rooms.map(r => r.room).sort(), ['creativity', 'diggitstaar', 'events', 'home', 'relationships', 'relationships-singles', 'staarsonic', 'staarverse', 'style', 'wellbeing', 'work']);
  for (const room of live.rooms) for (const control of [...room.picturedControls, ...room.barControls]) {
    // the same check the app applies to a message from the scene: an action it does not list for that world is dropped
    assert.equal(sceneAction({source: 'staar-scene-v1', type: 'select', world: room.world, action: control.action}, room.world), control.action, control.id);
    assert.ok(control.label.length > 1 && control.destination.length > 1, control.id);
  }
  for (const control of live.rooms.flatMap(r => r.picturedControls)) { // every pictured control lies inside its picture
    const [x0, y0, x1, y1] = control.rectPx, [w, h] = control.gridPx;
    assert.ok(x0 >= 0 && y0 >= 0 && x1 <= w && y1 <= h && x1 - x0 >= 44 && y1 - y0 >= 44, control.id);
  }
  const studio = live.rooms.find(r => r.room === 'diggitstaar');
  assert.equal(studio.picturedControls.length, 20); assert.equal(new Set(studio.picturedControls.map(c => c.action)).size, 19); // 20 controls, 19 studio tools (B258)
});
