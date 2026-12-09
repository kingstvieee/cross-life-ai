import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const scene = await read('../scene-src/worlds.js');
const build = await read('../scene-src/build.mjs');
const block = scene.slice(scene.indexOf('  const ROOM_ART_SHA={'), scene.indexOf('  function diggitstaar() {'));
const ROOMS = ['diggitstaar', 'home', 'work', 'creativity', 'wellbeing', 'relationships', 'relationships-singles', 'events', 'style', 'staarverse', 'staarsonic'];
const MASTER_FILE = {home: 'home', creativity: 'creativity', wellbeing: 'wellbeing', relationships: 'love', 'relationships-singles': 'love-singles', events: 'events',
  style: 'style', staarverse: 'staarverse', staarsonic: 'staarsonic', work: 'work'};
const config = key => { const name = /^[a-z]+$/.test(key) ? key : `'${key}'`, at = block.indexOf(`\n    ${name}:{grid:`); assert.ok(at > 0, key); return block.slice(at, block.indexOf('\n    ', at + 8) < 0 ? undefined : block.indexOf('bar:', at) + 400); };

test('B259/B272 every room except the Portal Hub has an exact-room definition (STAAR Work included since B272)', () => {
  for (const key of ROOMS) assert.match(config(key), /grid:\[\d+,\d+\]/, key);
  assert.match(block, /\n    work:\{grid:\[1671,941\]/);
  assert.doesNotMatch(block, /\n    hub:\{grid:/);
  // the hub keeps its own build even if a picture is supplied
  assert.match(scene, /const exactArt=world!=='hub'&&EXACT_ROOMS\[exactKey\]\?roomArt\(exactKey\):null;/);
  assert.match(scene, /const exactKey=world==='relationships'&&singles\?'relationships-singles':world;/);
  // without an accepted picture the room falls back to its earlier build, never to a blank scene
  assert.match(scene, /if\(exactArt\)exactRoom\(exactArt,EXACT_ROOMS\[exactKey\],exactKey\);\s*else \(\{hub,home,work/);
});

test('B259 each public room is pinned to the SHA-256 of its locked master file', async () => {
  for (const [key, file] of Object.entries(MASTER_FILE)) {
    const bytes = await readFile(new URL(`../assets/images/staarwardd/locked/${file}.png`, import.meta.url));
    const sha = createHash('sha256').update(bytes).digest('hex');
    assert.ok(block.includes(`${/^[a-z]+$/.test(key) ? key : `'${key}'`}:'${sha}'`), `${key} pin does not match locked/${file}.png`);
    assert.equal(bytes.readUInt32BE(16) / bytes.readUInt32BE(20) > 1.75 && bytes.readUInt32BE(16) / bytes.readUInt32BE(20) < 1.8, true, `${key} is 16:9`);
  }
  assert.match(build, /const masters=\{home:'home',creativity:'creativity',wellbeing:'wellbeing',relationships:'love','relationships-singles':'love-singles',events:'events',style:'style',staarverse:'staarverse',staarsonic:'staarsonic',work:'work'\};/);
});

test('B259/B260 a picture is accepted only when its own bytes hash to the pinned master', async () => {
  // B260: the scene hashes the bytes it is given; a declared checksum is no longer trusted
  assert.match(block, /const sha256=sha256Hex\(bytes\);if\(sha256!==pin\)return reject\('not-the-approved-master'\);/);
  assert.match(block, /const head=\/\^data:image\\\/\(jpeg\|png\);base64,\/\.exec\(a\.dataUrl\);if\(!head\)return reject\('not-a-picture'\);/);
  assert.doesNotMatch(block, /qaCopy|a\.sha256===/);
  // the owner-approved 2 Dec 2026 studio JPEG is the DIGGITSTAAR master, read from the repository by the local QA build
  assert.match(block, /diggitstaar:'d40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503'/);
  assert.match(build, /room==='diggitstaar'&&process\.env\.STAAR_LOCAL_DIGGITSTAAR_MASTER\?await artFor\(room,path\.resolve\(process\.env\.STAAR_LOCAL_DIGGITSTAAR_MASTER\)\):''/);
  assert.doesNotMatch(build, /approved-assets/); // the studio master is never read from the repository (main 0a0ca51)
  assert.doesNotMatch(build, /STAAR_LOCAL_STUDIO_ART_QA/);
  // an unstaged (web or ordinary) build still carries no studio picture: staging happens on the signed lanes only
  assert.match(await read('../components/staarwardd/diggitstaar-studio-source.ts'), /const diggitstaarStudio: number \| null = null;/);
  assert.match(await read('../.gitignore'), /^generated\/$/m);
});

test('B259 the home view is the artwork itself: raw pixels, its own camera, and only what that camera can see', () => {
  assert.match(block, /texture\.colorSpace=T\.NoColorSpace;texture\.generateMipmaps=false;/);
  assert.match(block, /scene\.background=new T\.Color\('#0b0a18'\);scene\.fog=null;/);
  assert.match(block, /FOV=60,ASPECT=art\.width\/art\.height/);
  // inside the picture: the artwork, behind a depth test from the artwork's own camera
  assert.match(block, /gl_FragColor=vec4\(n\.z\*\.5\+\.5<=far\+\.00004\?texture2D\(art,uv\)\.rgb:texture2D\(ambient,uv\)\.rgb\*\.8,1\.\);return;\}\}/);
  // the depth pass is drawn with a plain material: the room's materials read that depth texture, and a texture cannot be
  // read while it is the target being drawn to (those draws are dropped, and every surface would pass the test)
  assert.match(block, /studio\.traverse\(m=>\{if\(m\.isMesh&&!m\.userData\.staarUnseen\)\{own\.push\(\[m,m\.material\]\);m\.material=plain;\}\}\);\s*renderer\.setRenderTarget\(depthTarget\);renderer\.clear\(\);renderer\.render\(studio,projector\);renderer\.setRenderTarget\(null\);\s*for\(const \[m,material\] of own\)m\.material=material;/);
  // beyond its edges: a soft continuation, which can never reach inside the picture (the branch above has returned)
  // (B262: beyond the edges the room's own surfaces take over from the picture's edge colour; the art is never stretched there)
  const inside = block.indexOf('gl_FragColor=vec4(n.z*.5+.5<=far+.00004?'), beyond = block.indexOf("'gl_FragColor=vec4(mix(texture2D(ambient,eu).rgb*.85,room,smoothstep(0.,.07,edge)),1.);}'");
  assert.ok(inside > 0 && beyond > inside);
  assert.doesNotMatch(block.slice(beyond, beyond + 120), /texture2D\(art/);
  // looking around is a turn on the spot; the view never orbits or zooms away from the artwork's camera
  assert.match(block, /camera\.position\.copy\(EYE\);controls\.target\.set\(EYE\.x,EYE\.y,EYE\.z-\.01\);/);
  assert.match(block, /controls\.enableZoom=false;controls\.enablePan=false;/);
});

test('B259 every exact room has a created walkable floor, solid walls, and walks from the home view', () => {
  assert.match(block, /add\(new T\.PlaneGeometry\(RW,depth\)\.rotateX\(-Math\.PI\/2\),'#eef1f7','walkable',0,0,cz\)\.material\.uniforms\.floorFlag\.value=1;/);
  assert.match(block, /unseen\(add\(new T\.PlaneGeometry\(s,s\)\.rotateX\(-Math\.PI\/2\),'#dfe6f5','walkable',0,0,0\)\);/); // the vista room's deck: collision only
  assert.match(block, /const unseen=m=>\{m\.material=new T\.MeshBasicMaterial\(\{colorWrite:false,depthWrite:false\}\);m\.userData\.staarUnseen=true;return m;\};/);
  assert.match(block, /add\(new T\.BoxGeometry\(RW,wallH,\.2\),'#9fb4e8','solid',0,wallY,-RD\);/);
  assert.match(block, /testedFreeStart:\[0,0\],capsuleRadiusM:WALK_RADIUS_M/);
  assert.match(scene, /function enableTaggedWalking\(model, ?gltf, ?colliderScene ?= ?model, ?\{keepCamera ?= ?false\} ?= ?\{\}\)/);
  assert.match(scene, /enableTaggedWalking\(exactWalk\.navFrame,null,exactWalk\.studio,\{keepCamera:true\}\);/);
  assert.match(scene, /if\(facing\.lengthSq\(\)<1e-8\)return;/); // the home view sits 1 cm behind its target: walking must still read a heading
  // physical scale: one scene unit is one metre, so the Guardian is 1.9 m
  assert.match(scene, /walkableWorld=\{scale\};/);
});

test('B259/B261 the Guardian is placed against the picture; beside it he is framed automatically, with no button', () => {
  const fn = scene.slice(scene.indexOf('  function exactRoomGuardianSpot(footprint,height){'), scene.indexOf('  function diggitstaar() {'));
  // placed for the picture's own camera, so he stands in the same place on every screen shape
  assert.match(fn, /roomOverview=\{camera:picture,target:new T\.Vector3\(eye\.x,eye\.y,eye\.z-\.01\)\};/);
  assert.match(fn, /return found\(spot,true,0\);/);
  assert.match(fn, /return found\(spot,false,yaw\);/);
  // B261: the See Guardian button is gone, and placing him never moves the visitor's view
  assert.doesNotMatch(scene, /see-guardian|See Guardian/);
  assert.doesNotMatch(fn, /controls\.target/);
  assert.match(scene, /const spot=exactWalk\?exactRoomGuardianSpot\(footprint,dimensions\.y\*scale\):roomGuardianSpot\(/);
});

test('B259 controls painted in a picture keep their existing actions; no new action type is introduced', () => {
  const actions = [...block.matchAll(/'((?:tool|conversation):[a-z0-9]+)'/g)].map(m => m[1]);
  assert.ok(actions.length >= 20);
  for (const a of actions) assert.match(a, /^(tool:(gmail|video|images|scripts|voice|brand|campaign|editor|workflow|leads|integrations|dashboard|projects|workload|calendar|assets|analytics|team|website|rooms|devices|security|scenes|status|settings|more|schedule|finance|documents|workforce|employer|import|setup)|conversation:[0-2])$/, a);
  // tool actions exist in the DIGGITSTAAR studio (B258), the residence (B262) and STAAR Work (B272); the other rooms keep their three conversation choices
  for (const key of ROOMS.filter(k => k !== 'diggitstaar' && k !== 'home' && k !== 'work')) assert.doesNotMatch(config(key), /'tool:/, key);
  // B272 Work's painted tiles open its nine existing Work tools or its existing Work controls; never another portal
  for (const a of [...config('work').matchAll(/,'([a-z]+:[a-z0-9-]+|connections)'\]/g)].map(m => m[1]))
    assert.match(a, /^(tool:(schedule|projects|calendar|finance|documents|workforce|employer|import|setup)|work:(microsoft365|google-docs)|connections|conversation:0)$/, a);
  assert.doesNotMatch(config('work'), /'world:/);
  for (const a of [...config('home').matchAll(/'(tool:[a-z]+)'/g)].map(m => m[1])) assert.match(a, /^tool:(rooms|devices|security|scenes|status|settings|more)$/, a);
  assert.match(block, /const talk=labels=>labels\.map\(\(label,i\)=>\[label,'conversation:'\+i\]\);/);
});
