import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const scene = await read('../scene-src/worlds.js');
const build = await read('../scene-src/build.mjs');
const room = scene.slice(scene.indexOf('  function exactRoom(art,cfg,key){'), scene.indexOf('  // The room always opens on its artwork.'));

// The scene's lens, lifted out and run with a stand-in camera: where the whole picture lands on a given screen.
function lensFor(appChrome) {
  const from = room.indexOf('    const appChrome=window.STAAR_ROOM_APP_CHROME===true;'), to = room.indexOf('    camera.near=.05;camera.far=200;lens(viewWidth,viewHeight);');
  assert.ok(from > 0 && to > from);
  const body = {dataset: {}}, camera = {setViewOffset(fw, fh, x, y, w, h) { this.offset = {fw, fh, x, y, w, h}; }, updateProjectionMatrix() {}};
  const document = {body, head: {appendChild() {}}, createElement: () => ({}), querySelector: () => ({style: {}})};
  const ASPECT = 1672 / 941, ty = Math.tan(30 * Math.PI / 180);
  const lens = new Function('window', 'document', 'camera', 'ASPECT', 'ty', room.slice(from, to) + ';return lens;')({STAAR_ROOM_APP_CHROME: appChrome}, document, camera, ASPECT, ty);
  return (w, h) => { lens(w, h); const band = JSON.parse(body.dataset.roomBand);
    // what the camera actually shows at the band's edges, in tangent space: must be the picture's own 60 degree view
    const half = camera.offset.fh / 2, tanV = Math.tan(camera.fov * Math.PI / 360);
    const pxPerTan = half / tanV, cy = half - camera.offset.y, cx = camera.offset.fw / 2 - camera.offset.x;
    return {band, layout: body.dataset.roomLayout, tanTop: (cy - band.y) / pxPerTan, tanBottom: (band.y + band.h - cy) / pxPerTan, tanLeft: (cx - band.x) / pxPerTan, tanRight: (band.x + band.w - cx) / pxPerTan, ty, tx: ty * ASPECT, camera}; };
}

test('B261/B266 the picture is shown at its own 60 degrees: whole on a wide screen, filling the height on a tall one', () => {
  for (const appChrome of [false, true]) {
    const lens = lensFor(appChrome);
    for (const [w, h] of [[430, 737], [390, 700], [932, 294], [1600, 764], [1600, 900], [1024, 1366], [2000, 600]]) {
      const v = lens(w, h), label = `${appChrome ? 'app' : 'qa'} ${w}x${h}`;
      if (h > w * 1.05) { // B266 immersive: a phone held upright is filled by the room, centred; the walk pad keeps a slim floor strip
        assert.ok(Math.abs(v.band.h - (appChrome ? h - 108 : h - Math.round(h * .1))) <= 1, label + ' picture fills the height');
        assert.ok(Math.abs(v.band.x + v.band.w / 2 - w / 2) <= 1 && v.band.y === 0, label + ' picture centred');
      } else assert.ok(v.band.x >= 0 && v.band.y >= 0 && v.band.x + v.band.w <= w + 1 && v.band.h <= h + 1, label + ' whole picture inside a wide screen');
      assert.ok(Math.abs(v.band.w / v.band.h - 1672 / 941) < .01, label + ' band keeps the picture shape');
      for (const [got, want, edge] of [[v.tanTop, v.ty, 'top'], [v.tanBottom, v.ty, 'bottom'], [v.tanLeft, v.tx, 'left'], [v.tanRight, v.tx, 'right']])
        assert.ok(Math.abs(got - want) < .01, `${label} ${edge}: ${got} vs ${want}`);
      assert.ok(v.camera.fov <= 170, label);
    }
  }
});

test('B261 in the app the scene\'s own controls never sit on the picture: a side margin when there is room, else below it', () => {
  const lens = lensFor(true);
  const portrait = lens(430, 737), landscape = lens(932, 294), desktop = lens(1600, 764);
  assert.equal(portrait.layout, 'narrow'); assert.equal(landscape.layout, 'wide'); assert.equal(desktop.layout, 'wide');
  assert.ok(portrait.band.h <= 737 - 108, 'the walk pad and Reset view fit below the picture');
  for (const v of [landscape, desktop]) assert.ok(v.band.x >= 164, 'the walk pad and Reset view fit in the side margin');
  assert.match(room, /if\(appChrome\)\{document\.querySelector\('footer'\)\.style\.display='none';/); // the room's actions are native in the app (Tools)
  assert.match(room, /body\[data-room-layout="wide"\] \[role="group"\]\{right:12px!important;bottom:16px!important\}/);
  assert.match(room, /body\[data-room-layout="narrow"\] header\{inset:auto auto 12px 12px\}/);
  assert.match(build, /\(roomArt\?'window\.STAAR_ROOM_APP_CHROME=true;window\.STAAR_ROOM_ART='/);
  // the B260 short-frame rule no longer hides the walk pad of a picture room
  assert.ok(build.includes('body:not([data-room-layout]) [role="group"]{display:none!important}'));
});

test('B261 beyond the picture the room carries on calmly: the art inside, a soft copy at the edges, a dim calm floor and ceiling', () => {
  assert.match(room, /const calm=document\.createElement\('canvas'\);calm\.width=16;calm\.height=9;/);
  // (B262 replaced the stretched haze copy with the room's own surfaces, toned from the picture's nearest edge)
  assert.match(room, /vec2 eu=clamp\(vec2\(tan\(clamp\(az,-m,m\)\)\/tanHalf\.x,pv\)\*\.5\+\.5,0\.,1\.\);vec3 tone=texture2D\(haze,eu\)\.rgb;/);
  // (B273 brightened them to the edge colour's own strength, with panels and the picture's accent in a cove light)
  assert.match(room, /else if\(N\.y<-\.7\)room=tone\*\.62\+accent\*\.1;else\{/);
  // inside the picture nothing changed: the artwork itself wherever its camera can see
  assert.match(room, /gl_FragColor=vec4\(n\.z\*\.5\+\.5<=far\+\.00004\?texture2D\(art,uv\)\.rgb:texture2D\(ambient,uv\)\.rgb\*\.8,1\.\);return;/);
});

test('B261 the Guardian is framed by the camera when he lands, moves or speaks; the visitor always wins', () => {
  assert.match(room, /if\(!frame\.landed\)\{frame\.landed=true;frame\.until=now\+5200;\}/);
  assert.match(room, /if\(\(guardianLocomotion&&guardianLocomotion\.snapshot\(\)\.phase!=='idle'\)\|\|now-guardianSpeechAt<500\)frame\.until=Math\.max\(frame\.until,now\+3200\);/);
  assert.match(room, /if\(!zone\|\|zone\.inHomeView!==false\|\|!flight\|\|flight\.active\|\|!flight\.mount\)return;/); // only where he stands beside the picture
  assert.match(room, /controls\.addEventListener\('start',\(\)=>\{frame\.k=0;frame\.until=0;frame\.holdOff=performance\.now\(\)\+8000;\}\);/);
  assert.match(scene, /if\(accepted\)\{guardianSpeechAt=performance\.now\(\);requestDraw\(\);\}/); // only speech frames the app accepted count
  assert.match(scene, /exactWalk\?\.frameTick\(\);/);
  // he keeps his physical scale: the framing turns the camera, it never moves him or the visitor
  const tick = room.slice(room.indexOf('const frameTick=()=>{'), room.indexOf("controls.addEventListener('start'"));
  assert.doesNotMatch(tick, /scale|camera\.position\.(set|copy)|mount\.position\.(set|copy)/);
});
