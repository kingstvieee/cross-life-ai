import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const scene = await read('../scene-src/worlds.js');
const build = await read('../scene-src/build.mjs');
const room = scene.slice(scene.indexOf('  function exactRoom(art,cfg,key){'), scene.indexOf('  // The room always opens on its artwork.'));
const shader = room.slice(room.indexOf("fragmentShader:'uniform sampler2D art;"), room.indexOf("smoothstep(0.,.07,edge)),1.);}'});") + 40);

test('B262 beyond the picture the room is its own architecture: walls, ceiling and floor are toned from the edge, never a stretched copy of the art', () => {
  const beyond = shader.slice(shader.indexOf("'gl_FragColor=vec4(mix(texture2D(ambient,eu)"));
  assert.match(beyond, /gl_FragColor=vec4\(mix\(texture2D\(ambient,eu\)\.rgb\*\.85,room,smoothstep\(0\.,\.07,edge\)\),1\.\);/);
  assert.doesNotMatch(beyond, /texture2D\(art|texture2D\(haze,vec2\(\.5\+/); // no art and no stretched haze outside the picture
  // the tone is read at the picture's nearest edge (clamped), so a wall carries the colour of the room it continues
  assert.match(shader, /vec2 eu=clamp\(vec2\(tan\(clamp\(az,-m,m\)\)\/tanHalf\.x,pv\)\*\.5\+\.5,0\.,1\.\);vec3 tone=texture2D\(haze,eu\)\.rgb;/);
  assert.match(shader, /else if\(N\.y<-\.7\)room=tone\*\.62\+accent\*\.1;else\{/); // B273: at the edge colour's own strength
  // B273: only the 16 x 9 edge average is ever read beyond the picture (behind the visitor the two edges are blended)
  assert.match(shader, /'tone=mix\(tone,texture2D\(haze,vec2\(1\.-eu\.x,eu\.y\)\)\.rgb,\.5\*smoothstep\(m,3\.14159,abs\(az\)\)\);'/);
  // inside the picture: the artwork itself, unchanged
  assert.match(shader, /gl_FragColor=vec4\(n\.z\*\.5\+\.5<=far\+\.00004\?texture2D\(art,uv\)\.rgb:texture2D\(ambient,uv\)\.rgb\*\.8,1\.\);return;\}\}/);
  assert.ok(shader.indexOf('return;}}') < shader.indexOf("'gl_FragColor=vec4(mix(texture2D(ambient,eu)"));
});

test('B262 the floor is polished stone with a true reflection of the room, drawn without a feedback loop', () => {
  assert.match(shader, /if\(floorFlag>\.5&&N\.y>\.7\)\{vec4 mp=mirrorVP\*vec4\(vWorld,1\.\);vec2 mu=mp\.xy\/mp\.w\*\.5\+\.5;/);
  assert.match(shader, /float fres=\.22\+\.45\*pow\(1\.-max\(dot\(normalize\(eye-vWorld\),N\),0\.\),2\.\);room=tone\*\.5\+refl\*fres;/);
  assert.match(room, /const mirrorTarget=new T\.WebGLRenderTarget\(512,512\),mirrorVP=new T\.Matrix4\(\),blank=new T\.DataTexture/);
  const reflect = room.slice(room.indexOf('const reflect=()=>{'), room.indexOf('exactWalk={'));
  // the eye mirrored in the floor plane, looking along the mirrored direction
  assert.match(reflect, /mirrorCam\.position\.y=-camera\.position\.y;/);
  assert.match(reflect, /look\.y=-look\.y;up\.set\(0,1,0\)\.applyQuaternion\(camera\.quaternion\);up\.y=-up\.y;/);
  // nothing samples the target being drawn: every material reads a blank texture during the pass; floor and backdrop are hidden
  const swap = reflect.indexOf('for(const m of mats)m.uniforms.mirror.value=blank;'), draw = reflect.indexOf('renderer.setRenderTarget(mirrorTarget)');
  assert.ok(swap > 0 && draw > swap);
  assert.match(reflect, /floorMeshes\.includes\(o\)\|\|o\.userData\.staarBackdrop/);
  assert.match(reflect, /for\(const m of mats\)\{m\.uniforms\.mirror\.value=mirrorTarget\.texture;m\.uniforms\.mirrorReady\.value=1;\}/);
  // half the drawing buffer: a phone pays a quarter of the pixels for a blurred, Fresnel-weighted reflection
  assert.match(reflect, /rw=Math\.max\(256,Math\.round\(w\/2\)\),rh=Math\.max\(256,Math\.round\(h\/2\)\)/);
  assert.match(scene, /exactWalk\?\.reflect\(\);/);
});

test('B262 the recovered DIGGITSTAAR console is bundled, provenance-pinned, under the mobile budget and collision only', async () => {
  assert.match(scene, /import diggitstaarConsoleGlb from '\.\/room-meshes\/diggitstaar-console\.glb';\nconst ROOM_MESHES = \{diggitstaar: diggitstaarConsoleGlb\};/);
  assert.match(build, /loader:\{'\.glb':'base64'\}/);
  const glb = await readFile(new URL('../scene-src/room-meshes/diggitstaar-console.glb', import.meta.url));
  const sha = createHash('sha256').update(glb).digest('hex'), readme = await read('../scene-src/room-meshes/README.md');
  assert.equal(sha, '8f47c43eca3c9029bbcfea8dce91229e1da473a353e3b43d7a8a801db5251759');
  assert.ok(readme.includes(sha) && readme.includes('c7b54baba02707537a02b8b4f2c8ef04567dc84783f9dd53e176b936d5f70371'));
  assert.equal(glb.readUInt32LE(0), 0x46546c67); // 'glTF'
  assert.ok(glb.length < 15 * 1024 * 1024 && glb.length === 141260);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  assert.ok(json.extensionsUsed.includes('KHR_mesh_quantization'));
  assert.ok(!(json.extensionsUsed ?? []).includes('KHR_materials_volume'));
  // solid to the walker and the Guardian, never drawn over the picture
  assert.match(room, /m\.material=new T\.MeshBasicMaterial\(\{colorWrite:false,depthWrite:false\}\);\s*m\.userData\.staarUnseen=true;m\.userData\.staarCollisionRole='solid';m\.userData\.staarRoomMesh=true;/);
  assert.match(scene, /mesh:\{scale:4\.2,position:\[0,0,-1\.85\],yaw:0\},solids:\[\]/);
  // walking (and its collision world) is built only after the mesh is in the room
  assert.match(scene, /exactWalk\.meshReady\.then\(\(\)=>\{enableTaggedWalking\(exactWalk\.navFrame,null,exactWalk\.studio,\{keepCamera:true\}\);settleWorld\(\);\}\);/);
  // a mesh that cannot be parsed never blocks the room: it reports and the room walks without it
  assert.match(room, /\(\)=>\{report\('exact-room-mesh-unavailable',\{room:key\}\);resolve\(\);\}/);
});

test('B262 every control painted on the residence picture opens a working residence tool', async () => {
  const {roomControlRegistry} = await import('../scripts/room-control-registry.mjs');
  const {sceneAction} = await import('../src/scene-events.ts');
  const {RESIDENCE_TOOLS, residenceTool} = await import('../lib/staarwardd/residence-tools.ts');
  const home = (await roomControlRegistry()).rooms.find(r => r.room === 'home');
  assert.equal(home.picturedControls.length, 12);
  const painted = ['My Residence', 'Smart Controls', 'Security', 'Automations', 'Settings', 'Your Residence', 'Guardian', 'Explore Rooms', 'Control Devices', 'Security Center', 'Daily Scenes', 'More…'];
  assert.deepEqual(home.picturedControls.map(c => c.label), painted);
  for (const c of home.picturedControls.filter(c => c.action.startsWith('tool:'))) {
    const tool = residenceTool(c.action.slice(5));
    assert.ok(tool && tool.painted.includes(c.label), c.label); // the tool it opens carries the painted name
    assert.equal(c.destination, '/residence-tools?tool=' + tool.id);
  }
  assert.deepEqual(new Set(RESIDENCE_TOOLS.flatMap(t => t.painted)), new Set(painted.filter(p => p !== 'Guardian')));
  // the app takes residence actions only from the residence, and only these
  for (const id of ['rooms', 'devices', 'security', 'scenes', 'status', 'settings', 'more'])
    assert.equal(sceneAction({source: 'staar-scene-v1', type: 'select', world: 'home', action: 'tool:' + id}, 'home'), 'tool:' + id);
  for (const [world, action] of [['home', 'tool:gmail'], ['home', 'tool:unlock'], ['diggitstaar', 'tool:devices'], ['work', 'tool:security']])
    assert.equal(sceneAction({source: 'staar-scene-v1', type: 'select', world, action}, world), null, world + ' ' + action);
  // the floor dock's buttons are tapped on the floor where they are painted, so they line up from every viewpoint
  assert.match(room, /mattes\.floor=\{userData:\{studioPlane:\{n:new T\.Vector3\(0,1,0\),hit:\(u,v\)=>\{const r=ray\(u,v\);return EYE\.clone\(\)\.addScaledVector\(r,-EYE\.y\/Math\.min\(r\.y,-1e-4\)\);\}\}\}\};/);
  assert.equal(home.picturedControls.filter(c => c.layer === 'floor').length, 5);
  for (const c of home.picturedControls.filter(c => c.layer === 'floor')) assert.ok(c.rectPx[1] > 941 / 2, c.label + ' is below the horizon, on the floor');
});

test('B262 the residence tools are real screens on real records: signed-in only, persistent, honest about devices', async () => {
  const route = await read('../app/residence-tools.tsx'), modules = await read('../components/staarwardd/residence-modules.tsx'), env = await read('../app/environment.tsx');
  assert.match(route, /!signedIn \? <Text[^>]*>Sign in with your own account to use \{entry\.name\}\.<\/Text>/);
  for (const name of ['RoomsTool', 'DevicesTool', 'SecurityTool', 'ScenesTool', 'StatusTool', 'SettingsTool', 'MoreTool']) assert.match(route, new RegExp('<' + name + '[ />]'), name);
  assert.match(modules, /const response = await api\('\/api\/residence' \+ path, init\);/);
  for (const call of ["residence('/rooms', { method: 'POST'", "residence('/devices/' + device.id, { method: 'PATCH'", "residence('/security/mode', { method: 'POST'",
    "residence('/scenes/' + scene.id + '/run', { method: 'POST' })", "residence('/settings', { method: 'PATCH'", "residence('/status')"]) assert.ok(modules.includes(call), call);
  // loading, error and retry on every screen
  assert.match(modules, /if \(loading\) return <ActivityIndicator accessibilityLabel="Loading" color=\{gold\} \/>;/);
  assert.match(modules, /<Btn label="Try again" onPress=\{reload\} \/>/);
  assert.ok((modules.match(/<Loading loading=/g) ?? []).length >= 6);
  // never claims to reach a device, a lock or an emergency service
  assert.match(modules, /A device reaches the real world only when it is linked to a connected platform; until then a setting here is your record of how you want it\./);
  assert.match(modules, /no one is ever called from here/);
  assert.doesNotMatch(modules, /fetch\(|https?:\/\//);
  // the room screen routes residence actions to the residence screen and lists the tools in its Tools sheet
  assert.match(env, /if \(world === 'home'\) \{ const tool = residenceTool\(value\.slice\(5\)\); if \(tool\) openResidenceTool\(tool\.id\); \}/);
  assert.match(env, /\{world === 'home' && user && !user\.is_demo && <View style=\{\{ gap: 10 \}\}>/);
  const {deviceSummary, toggleFor} = await import('../lib/staarwardd/residence-tools.ts');
  assert.equal(deviceSummary('light', {on: true, brightness: 60}), 'On · 60%');
  assert.equal(deviceSummary('climate', {on: true, target_c: 22, mode: 'heat'}), '22°C · heat');
  assert.equal(deviceSummary('lock', {locked: false}), 'Unlocked');
  assert.deepEqual(toggleFor('lock', {locked: true}), {locked: false});
  assert.deepEqual(toggleFor('blinds', {open_percent: 40}), {open_percent: 0});
  assert.equal(toggleFor('sensor', {}), null);
});

test('B262 the residence backend is mounted, per account, rate limited and never contacts a device', async () => {
  const server = await read('../../backend/server.py'), backend = await read('../../backend/residence_modules.py');
  assert.match(server, /residence_router = build_residence_router\(db=db, require_account_user=require_account_user, limiter=rate_limit\)\napp\.include_router\(residence_router, prefix="\/api"\)/);
  assert.match(backend, /limiter\("residence_write:" \+ user_id, 300, 3600\)/);
  assert.match(backend, /response\.headers\["Cache-Control"\] = "no-store"/);
  assert.doesNotMatch(backend, /import (httpx|requests|aiohttp)|urlopen|smtplib/);
  assert.match(backend, /"emergency_services_contacted": False/);
  // B263: "applied" is claimed only when a connected platform reported the asked-for state
  assert.match(backend, /"applied_to_device": bool\(not simulated and in_sync\)/);
});
