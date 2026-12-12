import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createModelMotion, disposeModel } from './model-motion.js';
import {createGuardianLocomotion,createFootGroundGuard,createFootPlantAnchor,readRootMotion} from './guardian-locomotion.js';
import {createGuardianHeadTracking} from './guardian-head-tracking.js';
import {createGuardianIdle} from './guardian-idle.js';
import ROOM_RELIEF from './room-relief.json';
import {createGuardianGait, armRelax} from './guardian-gait.js';
import {createGuardianRegalia} from './guardian-regalia.js';
import {createPowerFlight, diveChase, diveChaseSide} from './guardian-power-flight.js';
import {inspectGuardianRigIntegrity} from './guardian-rig-integrity.js';
import {createWorldPhysicsProbe} from './world-physics-qa.js';
import { modelControls, hitControl } from './model-navigation.js';
import {installWorkControlOverlay} from './work-control-overlay.js';
import {moveCapsuleXZ, routeIsClear, WALK_RADIUS_M} from './player-collision.js';
import {createTriangleCollisionIndex} from './player-triangle-collision.js';
import {createGroundSupportIndex} from './player-ground-support.js';
import {createApprovedGuardianFaceMotion} from './guardian-face-motion.js';
import {applyGuardianSpeechFrame} from './guardian-speech-bridge.js';
import {createGuardianDevicePerformanceProbe} from './guardian-device-performance.js';
import {createPrivateWingPose,mountPrivateSpeakingFace} from './guardian-winged-fit.js';
import {createGuardianNeckPoseProbe} from './guardian-neck-pose-probe.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// B262: room architecture recovered from the owner's Tripo archive (mobile derivatives; masters unchanged, see room-meshes/README.md)
import diggitstaarConsoleGlb from './room-meshes/diggitstaar-console.glb';
const ROOM_MESHES = {diggitstaar: diggitstaarConsoleGlb};
import {ROOM_CONTROLS} from './room-controls.js';
import creativityVisual from './room-meshes/visual/creativity.glb';
import wellbeingVisual from './room-meshes/visual/wellbeing.glb';
import relationshipsVisual from './room-meshes/visual/relationships.glb';
import eventsVisual from './room-meshes/visual/events.glb';
import styleVisual from './room-meshes/visual/style.glb';
import staarverseVisual from './room-meshes/visual/staarverse.glb';
import staarsonicVisual from './room-meshes/visual/staarsonic.glb';
// B265: second-tier set pieces (single objects whose family fits the room; cities, worlds, districts and people are not set dressing and stay unplaced)
import teddyVisual from './room-meshes/visual/relationships-teddy.glb';
import storefrontVisual from './room-meshes/visual/style-storefront.glb';
import trophyVisual from './room-meshes/visual/events-trophy.glb';
import homeInterfaceVisual from './room-meshes/visual/home-smart-interface.glb';
// B264: textured Tripo masters (1024 px WebP, ~30k triangles, see room-meshes/visual/README.md) drawn as real room architecture
const ROOM_VISUALS = {creativity: [creativityVisual], wellbeing: [wellbeingVisual], relationships: [relationshipsVisual, teddyVisual], events: [eventsVisual, trophyVisual], style: [styleVisual, storefrontVisual], staarverse: [staarverseVisual], staarsonic: [staarsonicVisual], home: [homeInterfaceVisual]};
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { worldIds, worldNames, fallbackActions } from './navigation.js';

// GLB textures must decode through <img> (the page's CSP allows blob: images) and
// never through fetch(), which that CSP blocks (no connect-src). three's GLTFLoader
// would pick its fetch-based ImageBitmapLoader on iOS 17+ and in WKWebView (no
// "Safari" user-agent token) and silently drop every embedded texture, including
// the Guardian's face atlas. This plugin swaps in the <img>-based TextureLoader.
const offlineGltfLoader = () => new GLTFLoader().register(parser => {
  parser.textureLoader = new T.TextureLoader(parser.options.manager);
  return {name: 'STAAR_offline_image_decoder'};
});

// Arc-length sampling keeps the Guardian moving evenly between waypoints.
// Ease on the distance, not the spline parameter, so the flare and touchdown
// slow to a stop even when the control points are unevenly spaced.
const guardianArrivalSpline = (presentation) => {
  const points = presentation
    ? [[4.8,4.9,-10], [2.45,4.12,-7.1], [-.98,2.3,-4.05], [-.68,.32,-1.04], [0,0,0]]
    : [[5.2,6.2,-11.5], [2.66,5.05,-8.35], [-1.45,2.9,-4.85], [-.78,.38,-1.16], [0,0,0]];
  return new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)),false,'centripetal');
};
const guardianFlightDistance = progress => progress * progress * (3 - 2 * progress);
const ids = worldIds;
const names = worldNames;
const requested = window.STAAR_WORLD || new URLSearchParams(location.search).get('world') || 'hub';
const world = ['hub', ...ids].includes(requested) ? requested : 'hub';
const singles = world === 'relationships' && (window.STAAR_VARIANT || new URLSearchParams(location.search).get('variant')) === 'singles';
const guardianPresentation = world === 'hub' && window.STAAR_GUARDIAN_PRESENTATION === true;
if (guardianPresentation) {
  document.body.style.background = document.documentElement.style.background = 'transparent';
  document.querySelector('header').hidden = document.querySelector('footer').hidden = true;
  document.querySelector('header').style.display = document.querySelector('footer').style.display = 'none';
}
// The signed-in Home: a full-screen portal ring the React Native hub overlays
// with its own header and controls. The HTML chrome stays reachable for
// VoiceOver but is visually hidden while WebGL is healthy.
const immersiveHub = world === 'hub' && !guardianPresentation;
// B255: every locked room (the ten portal worlds and the Singles Lounge) mounts the same release-gated Guardian
// as the hub. Guest / read-only scenes never do: they receive no Guardian bytes at all.
const reduced =window.STAAR_REDUCE_GUARDIAN_MOTION === true || matchMedia('(prefers-reduced-motion: reduce)').matches;
const readOnly = window.STAAR_SCENE_READ_ONLY === true;
const roomGuardian = world !== 'hub' && !readOnly;
const signedWorkRoom = world === 'work' && window.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW?.signedInternalReview === true;
const lockedInteriorRequired = window.STAAR_REQUIRE_LOCKED_INTERIOR === true;
let signedWorkReady = false;
let lockedInteriorReady = false;
let canvas = document.querySelector('canvas');
const browserRuntime = !window.ReactNativeWebView;
const session = window.STAAR_SCENE_SESSION || '';
const report = (type, data = {}) => {
  if (readOnly && type !== 'ready' && type !== 'unavailable') return;
  const event = { source: 'staar-scene-v1', world, session, type, ...data };
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(event));
  else parent.postMessage(event, '*');
};
const addNavigationFallback = () => {
  // A failed hub must show its accessible fallback controls again.
  document.body.classList.remove('hub-immersive');
  document.querySelector('#hub-caption')?.remove();
  const actions = document.querySelector('#actions');
  if (!actions) return;
  actions.replaceChildren();
  document.querySelector('footer').style.display='';
  for (const [label, action] of readOnly ? [] : fallbackActions(world)) {
    const button = document.createElement('button');
    button.textContent = label;
    button.addEventListener('click', () => report('select', { action }));
    actions.append(button);
  }
};
let renderer;
const rendererOptions = { alpha: guardianPresentation, antialias: true, powerPreference: 'low-power' };
try { renderer = new T.WebGLRenderer({ canvas, ...rendererOptions }); }
catch {
  if (browserRuntime) {
    // Retry on a fresh canvas: a failed context can leave the original unusable.
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement); canvas = replacement;
    try { renderer = new T.WebGLRenderer({ canvas, ...rendererOptions, antialias: false, powerPreference: 'default' }); }
    catch { /* Unsupported WebGL2 must remain an honest fallback. */ }
  }
  if (!renderer) {
    document.querySelector('#status').textContent = readOnly ? 'The guest 3D preview is unavailable on this device.' : '3D rendering is unavailable on this device. Navigation remains available below.';
    document.querySelector('#reset').hidden = true;
    addNavigationFallback();
    report('unavailable', { reason: 'webgl_context_unavailable' });
  }
}
if (renderer) {
  const scene = new T.Scene();
  const bright = ['work','wellbeing','style'].includes(world);
  scene.background = new T.Color(bright ? '#c8dcec' : '#020611');
  if (guardianPresentation) scene.background = null;
  else if (immersiveHub) scene.fog = new T.Fog('#0b0a14', 34, 120);
  else scene.fog = new T.Fog(scene.background, 38, 150);
  // WKWebView can run this script before React Native has laid the web view out
  // (0x0 or a stale size). Measure the canvas box, keep CSS at 100% and resize
  // again from a ResizeObserver instead of trusting innerWidth once.
  const viewportSize = () => [
    Math.max(1, Math.round(canvas.clientWidth || innerWidth || document.documentElement.clientWidth || 1)),
    Math.max(1, Math.round(canvas.clientHeight || innerHeight || document.documentElement.clientHeight || 1)),
  ];
  let [viewWidth, viewHeight] = viewportSize();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, immersiveHub ? 2 : 1.5));
  renderer.setSize(viewWidth, viewHeight, false);
  // Hub: Khronos PBR Neutral keeps the skyline photo, portal artwork and brand colours
  // faithful (no hue shift) while still rolling off bright highlights for bloom.
  renderer.toneMapping = immersiveHub ? T.NeutralToneMapping : T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = lockedInteriorRequired ? .74 : immersiveHub ? 1 : 1.1;
  const createEnvironment = () => immersiveHub ? hubEnvironment() : (() => {
    const room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
    const target = pmrem.fromScene(room, .04); room.dispose(); pmrem.dispose(); return target;
  })();
  let env;
  try { env = createEnvironment(); } catch (error) {
    if (!browserRuntime) throw error;
    // Direct lights remain available when reflection prefiltering fails.
    renderer.setRenderTarget(null);
  }
  if (env) scene.environment = env.texture;
  if (lockedInteriorRequired) scene.environmentIntensity = .52;
  const sceneLights = {hemi: new T.HemisphereLight('#d6edff', '#392818', lockedInteriorRequired ? .65 : immersiveHub ? .35 : bright ? 3 : 1.6), dirs: []}; // B267: rooms re-light these
  scene.add(sceneLights.hemi);
  if (immersiveHub) scene.add(new T.AmbientLight('#cbd5ff', .45));
  for (const [color, intensity, position] of immersiveHub
    ? [['#ffe6c0',1.5,[6,15,9]],['#7cbcff',1.1,[-10,5,-5]]]
    : lockedInteriorRequired ? [['#fff0d5',2.1,[5,12,8]],['#c3baf4',.8,[-7,7,-7]]]
    : [['#fff3dc',4,[6,15,9]],['#5daeff',2,[-10,5,-5]]]) {
    const light = new T.DirectionalLight(color, intensity); light.position.set(...position); scene.add(light, light.target); sceneLights.dirs.push(light);
  }
  const camera = new T.PerspectiveCamera(48, viewWidth / viewHeight, .1, immersiveHub ? 700 : 180);
  camera.position.set(0,5.6,17);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0,2.2,-1); controls.enableDamping = !reduced;
  controls.minDistance = 3; controls.maxDistance = 28; controls.maxPolarAngle = Math.PI*.48;
  const animated = [], clickable = [], modelMotions = [];
  let disposed = false;
  let hubRig = null, hubStage = null, hubLoopReady = false, hubBloom = null;
  let guardianArrivalPending = false;
  let workGuardianStarted=false;
  let workLandingNavigation=null;
  function startWorkGuardian(enabled){
    if(world!=='work'||!roomGuardian||disposed||!enabled||workGuardianStarted)return false;
    workGuardianStarted=true;approvedArmoredGuardian();return true;
  }
  let presentationFlightActive = false;
  let frame=0, visible=!document.hidden, firstFrameReady=false, lastFrameAt=null, activeSeconds=0;
  let hubPowerFlight = null; // B277: {pf, begin(i)} once the wingless Guardian's power flight is mounted
  let hubGuardianFlight = null; // immersive hub: {flight, guardian, active} once the Guardian model is mounted
  let guardianGait = null, guardianArmRelax = null, guardianRegalia = null; // B269 whole-body walk layer, relaxed arms
  let roomGuardianFlight = null; // B255 rooms: {mount, flight, guardian, active, spot} once mounted
  let guardianPlacementQa = null; // QA only: where he stands and whether his feet are on the surface
  let hubPortalQa = null; // QA only: on-screen centre and visibility of every ring card
  let importedControls = [];
  let lockedControlTargets = [];
  let workControlOverlay = null;
  let walkController = null;
  let exactWalk = null, guardianSpeechAt = 0;
  const EXACT_ROOM_PERSONAL_SPACE_M = 1;
  // B260: an exact room is one picture on a few flat surfaces, so it is drawn at the screen's own pixel density (to 3x)
  // while that stays under about 2.3 million pixels: the small upright room on a phone is as sharp as the picture.
  const exactRoomPixelRatio = (w, h) => Math.max(1, Math.min(devicePixelRatio || 1, 3, Math.sqrt(2300000 / Math.max(1, w * h)))); // B259: an exact room's created floor, walked like a world file
  let roomOverview = null; // B256: the room's own view, kept when walking takes the camera
  // B257: a room you can walk in is at human scale. The walker capsule is 1.7 file metres; the Guardian stands
  // 1.9 file metres there. The hub entrance and the camera-only rooms keep his heroic 3.65 m presence.
  const WALKABLE_ROOM_GUARDIAN_M = 1.9, HEROIC_GUARDIAN_M = 3.65, HEROIC_BODY_RADIUS = .42;
  let walkableWorld = null, roomGuardianBodyRadius = HEROIC_BODY_RADIUS;
  let guardianFaceMotion = null;
  let mountedGuardianFaceSha256 = null;
  let guardianLocomotion = null;
  let guardianFaceHome = null;
  let guardianHeadTracking = null;
  let guardianNeckPoseQa = null;
  const worldQaEnabled=window.STAAR_WORLD_COLLISION_QA===true && world!=='hub';
  let worldPhysicsQa=null;
  const guardianDeviceQa = window.STAAR_GUARDIAN_QA === true && (world === 'hub' || roomGuardian)
    ? createGuardianDevicePerformanceProbe() : null;
  // This does not create speech cues. Actual verified audio playback must supply
  // session-bound, timestamped cue packets. Unverified packets neutralize the face.
  const onHostFaceFrame=e=>{
    let packet=e?.data;
    if(typeof packet==='string'){try{packet=JSON.parse(packet);}catch{return;}}
    if(packet?.source==='staar-world-physics-qa-request-v1' &&
        packet.session===session && worldQaEnabled){
      report('world-physics-qa',{metrics:worldPhysicsQa?.snapshot()??{
        schema:'staar-world-physical-device-qa-telemetry-v1',worldKey:world,
        decision:'UNVERIFIED',reason:'no_verified_world_model'}});
      return;
    }
    if(packet?.source==='staar-guardian-travel-v1' && packet.session===session && packet.type==='exit'){
      guardianWalkOut(typeof packet.to==='string'?packet.to.slice(0,80):'');
      return;
    }
    if(packet?.source==='staar-guardian-locomotion-qa-command-v1' &&
        packet.session===session && window.STAAR_GUARDIAN_QA===true && (world==='hub'||roomGuardian)){
      // Starting from somewhere other than his mark: face the mark first, so a walk heads back across the stage.
      const yawBefore=guardianFaceHome?.guardian.rotation.y;
      if(packet.mode!=='idle' && guardianFaceHome && guardianLocomotion?.snapshot().mode==='idle'){
        const {guardian:g,home:h,room}=guardianFaceHome, ox=h.x-g.position.x, oz=h.z-g.position.z;
        if(Math.hypot(ox,oz)>.05)g.rotation.y=Math.atan2(ox,oz);
        // B255 rooms: from his mark, set off along the clearest heading of the room
        else if(room)g.rotation.y=room.spot.walkHeading-room.mount.rotation.y;
      }
      if(packet.mode!=='idle' && guardianFaceHome && guardianLocomotion?.snapshot().mode==='idle'){
        const room=guardianFaceHome.legFits(packet.mode);
        if(!room.fits){
          // not enough floor to start, stride and stop cleanly: refuse rather than slide or clip into the scenery
          guardianFaceHome.cancelLeg();guardianFaceHome.guardian.rotation.y=yawBefore;requestDraw();
          report('guardian-locomotion-qa',{accepted:false,mode:'idle',reason:'not-enough-room',neededMeters:room.needed,availableMeters:room.available,physicalIphoneMotionCertified:false});
          return;
        }
      }
      const accepted=guardianLocomotion?.setMode(packet.mode)===true;
      if(accepted&&packet.mode!=='idle'&&guardianFaceHome&&guardianLocomotion.snapshot().phase!=='idle')guardianFaceHome.startLeg();
      report('guardian-locomotion-qa',{accepted,mode:guardianLocomotion?.snapshot().mode??'idle',
        rootMotion:guardianLocomotion?.snapshot().rootMotion===true,physicalIphoneMotionCertified:false});
      if(accepted)requestDraw();
      return;
    }
    if(packet?.source==='staar-hub-portal-qa-request-v1' && packet.session===session && hubPortalQa){
      report('hub-portal-qa',hubPortalQa());
      return;
    }
    if(packet?.source==='staar-guardian-device-qa-request-v1' &&
        packet.session===session && guardianDeviceQa){
      report('guardian-device-qa',{metrics:guardianDeviceQa.snapshot(),placement:guardianPlacementQa?.()??null});
      return;
    }
    if(!packet||packet.source!=='staar-native-guardian-audio-v1')return;
    const accepted=applyGuardianSpeechFrame(guardianFaceMotion,packet,{
      session,modelSha256:mountedGuardianFaceSha256,
    });
    guardianDeviceQa?.packet(packet,accepted);
    if(accepted){guardianSpeechAt=performance.now();requestDraw();}
  };
  window.addEventListener('message',onHostFaceFrame);

  // Only independently accepted production models can be loaded through the
  // approved asset gate. Review-only offline GLBs are never auto-mounted.
  function enableTaggedWalking(model, gltf, colliderScene=model, {keepCamera=false}={}) {
    // Fails closed. QA builds say which check refused walking (B256 gate evidence), production stays silent.
    const walkUnavailable=reason=>{if(worldQaEnabled)report('navigation-unavailable',{reason});return false;};
    // GLTFLoader does not necessarily copy asset-level extras to scene.userData.
    const nav=gltf?.parser?.json?.extras?.staarNavigationCandidate ||
      model.userData?.staarNavigationCandidate;
    const spawn=nav?.testedFreeStart||nav?.spawnFixture;
    if(!Array.isArray(spawn)||spawn.length!==2||spawn.some(n=>!Number.isFinite(n))||
      !Number.isFinite(nav?.capsuleRadiusM)||Math.abs(nav.capsuleRadiusM-WALK_RADIUS_M)>.01)
      return walkUnavailable('navigation-metadata-invalid');
    const solids=[];
    colliderScene.traverse(node=>{
      if(!node.isMesh || node.userData?.staarCollisionRole!=='solid')return;
      const bounds=new T.Box3().setFromObject(node);
      if(bounds.isEmpty())return;
      const b={minX:bounds.min.x,maxX:bounds.max.x,
        minZ:bounds.min.z,maxZ:bounds.max.z,
        minY:bounds.min.y,maxY:bounds.max.y};
      if(Object.values(b).every(Number.isFinite))solids.push(b);
    });
    if(!solids.length||solids.length>1024)return walkUnavailable('no-solid-meshes');
    // Original Build 201/214 candidate routes were authored in GLB XY with Z-up.
    // Transform the authored fixture through the model matrix, never treat XY
    // floor coordinates as raw viewer XZ coordinates.
    model.updateMatrixWorld(true);
    const floorPoint=(x,y)=>nav.coordinateSystem==='XZ_Y_UP'?new T.Vector3(x,0,y):new T.Vector3(x,y,0);
    const rawSpawn=floorPoint(spawn[0],spawn[1]).applyMatrix4(model.matrixWorld);
    const scale=model.scale.x,feet=rawSpawn.y;
    const current={x:rawSpawn.x,z:rawSpawn.z};
    const params={feet,radius:WALK_RADIUS_M*scale,height:1.7*scale};
    // Exact triangle narrow phase: role-tagged meshes only, transformed by
    // real Three.js model matrices. Never silently fall back to AABB-only walking.
    // A missing, corrupt, or oversized collision index fails closed.
    const triangles=[],groundTriangles=[],p=new T.Vector3();
    let geometryInvalid=false;
    colliderScene.updateMatrixWorld(true);
    colliderScene.traverse(node=>{
      if(geometryInvalid || !node.isMesh)return;
      // Build237 'walkable_candidate' and 'visual_only' MUST NOT confer ground authority.
      const role=node.userData?.staarCollisionRole;
      if(role!=='solid'&&role!=='walkable')return;
      const pos=node.geometry?.getAttribute('position'),indices=node.geometry?.index;
      if(!pos || pos.itemSize!==3 || !Number.isInteger(pos.count) || pos.count<3){
        geometryInvalid=true;return;
      }
      const count=indices?indices.count:pos.count;
      if(count%3!==0 || count>195000 || triangles.length+groundTriangles.length+count/3>65000){
        geometryInvalid=true;return;
      }
      const vert=i=>{
        const index=indices?indices.getX(i):i;
        if(!Number.isInteger(index)||index<0||index>=pos.count){
          geometryInvalid=true;return [NaN,NaN,NaN];
        }
        p.fromBufferAttribute(pos,index).applyMatrix4(node.matrixWorld);
        return [p.x,p.y,p.z];
      };
      for(let k=0;k<count;k+=3){
        const tri=[vert(k),vert(k+1),vert(k+2)];
        if(geometryInvalid || tri.some(v=>!v.every(Number.isFinite))){
          geometryInvalid=true;return;
        }
        if(role==='solid')triangles.push(tri);else groundTriangles.push(tri);
      }
    });
    if(geometryInvalid || !triangles.length || !groundTriangles.length)return walkUnavailable('no-walkable-floor-or-invalid-geometry');
    const collisionIndex=createTriangleCollisionIndex(triangles,{
      feet,height:params.height,cellSize:Math.max(.25,Math.min(1,.5*scale))
    });
    if(!collisionIndex.ok)return walkUnavailable('collision-index-invalid');
    const groundIndex=createGroundSupportIndex(groundTriangles);
    if(!groundIndex.ok)return walkUnavailable('ground-index-invalid');
    const groundOptions={feet,maxDrop:.3*scale,maxRise:.18*scale,radius:params.radius*.7};
    const worldBlocks=point=>collisionIndex.collides(point,params.radius) ||
      !groundIndex.supportAt(point,groundOptions).supported;
    // B256: the room's Guardian is solid to the walker too (his body, not his wing span). A step may never bring the
    // capsule closer to him while it overlaps him, but stepping away is always allowed, so nobody is ever trapped.
    const guardianAt=new T.Vector3();
    const guardianBlocks=(point,from)=>{
      const g=guardianFaceHome?.room?guardianFaceHome.guardian:null;
      if(!g||!g.visible)return false;
      g.getWorldPosition(guardianAt);
      // B259: an exact room is walked in first person, so the visitor also keeps a conversational distance from him:
      // at 1.57 m his head and shoulders sit in the view instead of his face filling it
      const reach=roomGuardianBodyRadius+params.radius+(exactWalk?EXACT_ROOM_PERSONAL_SPACE_M:0),d=Math.hypot(point.x-guardianAt.x,point.z-guardianAt.z);
      return d<reach&&(!from||d<Math.hypot(from.x-guardianAt.x,from.z-guardianAt.z)-1e-6);
    };
    const collisionPredicate=point=>worldBlocks(point);
    if(collisionPredicate(current))return walkUnavailable('spawn-blocked-or-unsupported');
    // Renderer-space route must match the source GLB's reviewed path. Even an
    // otherwise walkable model fails closed when the authored portal route
    // contains a blocked segment or incorrect start metadata.
    const route=nav?.routePointsM;
    if(!Array.isArray(route)||route.length<2||route.length>1024 ||
       route.some(v=>!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)))return walkUnavailable('route-metadata-invalid');
    const transformedRoute=route.map(([x,y])=>{
      const v=floorPoint(x,y).applyMatrix4(model.matrixWorld);
      return {x:v.x,z:v.z};
    });
    if(Math.hypot(transformedRoute[0].x-current.x,transformedRoute[0].z-current.z)>.2*scale)
      return walkUnavailable('route-start-not-at-spawn');
    if(!routeIsClear(transformedRoute,solids,{...params,collisionPredicate}) ||
       !groundIndex.routeSupported(transformedRoute,groundOptions))return walkUnavailable('route-blocked-or-leaves-floor');
    // A small navigation marker is not a replacement for the locked Guardian.
    const marker=new T.Mesh(new T.CylinderGeometry(.20,.20,.09,20),
      new T.MeshStandardMaterial({color:'#e9ce92',metalness:.9,roughness:.15,
      emissive:'#b28e55',emissiveIntensity:.45}));
    const initialGround=groundIndex.supportAt(current,groundOptions);
    if(!initialGround.supported)return walkUnavailable('spawn-not-on-floor');
    if(signedWorkRoom||lockedInteriorRequired)workLandingNavigation={triangles,groundIndex,groundOptions};
    marker.position.set(current.x,initialGround.height+.045*scale,current.z);
    marker.visible=false; // B282: the walker's spot is never drawn as a disc on the floor of a 3D room
    scene.add(marker);
    worldPhysicsQa?.placement({scale:model.scale.x,position:model.position.toArray(),rotationX:model.rotation.x,
      spawnPoint:{x:current.x,y:initialGround.height,z:current.z}});
    const held=new Set();
    const directions={ArrowUp:'forward',KeyW:'forward',ArrowDown:'back',
      KeyS:'back',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
    const onDown=e=>{
      const key=e.code==='ShiftLeft'||e.code==='ShiftRight'?'run':directions[e.code];
      if(!key||e.metaKey||e.ctrlKey||e.altKey)return;
      held.add(key);e.preventDefault();requestDraw();};
    const onUp=e=>{
      const key=e.code==='ShiftLeft'||e.code==='ShiftRight'?'run':directions[e.code];
      if(key){held.delete(key);e.preventDefault();}};
    const onBlur=()=>held.clear();
    addEventListener('keydown',onDown);addEventListener('keyup',onUp);addEventListener('blur',onBlur);
    const pad=document.createElement('div');
    pad.setAttribute('role','group');pad.setAttribute('aria-label','Move through 3D world');
    pad.style.cssText='position:absolute;right:12px;bottom:90px;z-index:5;display:grid;grid-template-columns:repeat(3,44px);grid-template-rows:repeat(2,44px);gap:4px;touch-action:none';
    const add=(label,key,col,row)=>{
      const btn=document.createElement('button');btn.textContent=label;
      btn.setAttribute('aria-label','Walk '+key);btn.style.gridColumn=String(col);
      btn.style.gridRow=String(row);btn.style.touchAction='none';
      btn.addEventListener('pointerdown',e=>{e.preventDefault();held.add(key);requestDraw();});
      for(const eventName of ['pointerup','pointercancel','pointerleave'])
        btn.addEventListener(eventName,()=>held.delete(key));
      pad.append(btn);
    };
    add('↑','forward',2,1);add('←','left',1,2);add('↓','back',2,2);add('→','right',3,2);
    add('Run','run',1,1);
    document.body.append(pad);
    walkController={
      pressedCount:()=>held.size,
      // B257: where the walker stands, so the room Guardian never walks into them
      body:()=>({x:current.x,z:current.z,radius:params.radius}),
      tick(delta){
        if(!held.size||!Number.isFinite(delta)||delta<=0)return;
        const facing=controls.target.clone().sub(camera.position);facing.y=0;
        if(facing.lengthSq()<1e-8)return;facing.normalize(); // an exact room looks from 1 cm behind its target
        const side=new T.Vector3(-facing.z,0,facing.x);
        let dx=0,dz=0;
        const f=(held.has('forward')?1:0)-(held.has('back')?1:0);
        const strafe=(held.has('right')?1:0)-(held.has('left')?1:0);
        dx=f*facing.x+strafe*side.x;dz=f*facing.z+strafe*side.z;
        const magnitude=Math.hypot(dx,dz);if(!magnitude)return;
        // Body animation selection remains separate: the approved 3D model must
        // actually have independently accepted locomotion clips before playback.
        const speed=(held.has('run')?3.65:1.65)*scale;
        const distance=Math.min(delta,.075)*speed;
        const from={x:current.x,z:current.z};
        const result=moveCapsuleXZ(current,{x:dx/magnitude*distance,z:dz/magnitude*distance},solids,
          {...params,collisionPredicate:point=>worldBlocks(point)||guardianBlocks(point,from),maxDelta:Math.max(.6,3*scale)});
        const shiftX=result.point.x-current.x,shiftZ=result.point.z-current.z;
        current.x=result.point.x;current.z=result.point.z;
        marker.position.x=current.x;marker.position.z=current.z;
        const grounded=groundIndex.supportAt(current,groundOptions);
        if(grounded.supported)marker.position.y=grounded.height+.045*scale;
        camera.position.x+=shiftX;camera.position.z+=shiftZ;
        controls.target.x+=shiftX;controls.target.z+=shiftZ;
        if(Math.abs(shiftX)+Math.abs(shiftZ)>.001)controls.update();
        worldPhysicsQa?.movement({distance:Math.hypot(shiftX,shiftZ),
          blocked:result.blocked,running:held.has('run'),
          position:{x:current.x,y:marker.position.y-.045*scale,z:current.z}});
      },
      dispose(){
        held.clear();removeEventListener('keydown',onDown);
        removeEventListener('keyup',onUp);removeEventListener('blur',onBlur);
        pad.remove();scene.remove(marker);marker.geometry.dispose();marker.material.dispose();
      },
    };
    roomOverview={camera:camera.clone(),target:controls.target.clone()};
    walkableWorld={scale};
    if(!keepCamera){ // B259: the exact studio walks from its home view (the artwork's camera), first person
      camera.position.set(current.x,feet+3.4*scale,current.z+6*scale);
      controls.target.set(current.x,feet+1.15*scale,current.z);
      // Build 127 walkable interiors: a standing eye height inside the room
      if(lockedInteriorRequired){camera.position.y=feet+1.75*scale;controls.target.y=feet+1.9*scale;}
      controls.update();controls.saveState();
    }
    worldPhysicsQa?.navigationReady({groundTriangleCount:groundIndex.triangleCount,
      solidTriangleCount:collisionIndex.triangleCount,routePassed:true});
    report('navigation-ready',{collisionMode:'tagged-triangle-capsule',
      solidMeshes:solids.length,solidTriangles:collisionIndex.triangleCount,
      collisionCells:collisionIndex.gridCellCount,
      walkableTriangles:groundIndex.triangleCount,
      groundGapGuardActive:true,offlineRouteVerifiedAgainstLoadedTriangles:true,
      actualPortalEndpointsCertified:false,deviceCertified:false});
    return true;
  }

  const material = (color,metalness=0,roughness=.4,emissive='#000000',emissiveIntensity=0) => new T.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity});
  const chrome = material('#c8d4e1',1,.16), gold = material('#cba15b',1,.22), black = material('#090f18',.75,.2), white = material('#f0ede6',.15,.55);
  const blue = material('#56c9ff',.3,.2,'#008aff',2), amber = material('#ffc377',.5,.2,'#ff861c',2), violet = material('#baaeff',.4,.2,'#7930ff',2), ruby = material('#8c1536',.2,.4), green = material('#345d3b',.05,.8);
  function mesh(geometry,mat,x=0,y=0,z=0,parent=scene) { const m = new T.Mesh(geometry,mat); m.position.set(x,y,z); parent.add(m); return m; }
  const box = (x,y,z,w,h,d,mat=chrome,parent=scene) => mesh(new T.BoxGeometry(w,h,d),mat,x,y,z,parent);
  const sphere = (x,y,z,r,mat=chrome,parent=scene) => mesh(new T.SphereGeometry(r,32,20),mat,x,y,z,parent);
  const cylinder = (x,y,z,r,h,mat=chrome,parent=scene) => mesh(new T.CylinderGeometry(r,r,h,48),mat,x,y,z,parent);
  function ring(x,y,z,r,tube,mat=chrome,flat=false,parent=scene) {const m=mesh(new T.TorusGeometry(r,tube,12,80),mat,x,y,z,parent);if(flat)m.rotation.x=Math.PI/2;return m;}
  function line(points,mat=blue,radius=.025,parent=scene) {return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),48,radius,8,false),mat,0,0,0,parent);}
  function text(label,x,y,z,width=3,parent=scene) {
    const c=document.createElement('canvas');c.width=1024;c.height=160;const ctx=c.getContext('2d');ctx.fillStyle='#edf4ff';ctx.font='500 56px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,512,80,980);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    return mesh(new T.PlaneGeometry(width,width*160/1024),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),x,y,z,parent);
  }
  function panel(label,action,x,y,z,accent=blue,width=3) {
    const g=new T.Group();g.position.set(x,y,z);scene.add(g);
    box(0,0,0,width,.8,.16,black,g);box(0,-.42,.02,width,.035,.2,accent,g);text(label,0,.02,.1,width*.92,g);
    if (!readOnly) { g.userData={label,action};clickable.push(g); }
    return g;
  }
  function floor(r=13,mat=black) {cylinder(0,-.25,0,r,.45,mat);for(let n=3;n<r;n+=3)ring(0,.01,0,n,.014,gold,true);ring(0,.02,0,r-.1,.045,chrome,true);}
  function plinth(x=0,z=0,r=2.7,accent=blue) {cylinder(x,.2,z,r,.4);cylinder(x,.45,z,r*.93,.15,black).userData.staarGuardianStage=true;ring(x,.55,z,r*.9,.035,accent,true);ring(x,.12,z,r,.035,gold,true);}
  function skyline(day=false) {
    for(let i=0;i<42;i++){const x=(i-21)*1.45,h=1.5+((i*17)%13)*.45,z=-30+Math.sin(i*7)*3;box(x,h/2,z,1.05,h,.9,day?chrome:black);for(let y=1;y<h;y+=.55)box(x,y,z+.46,.65,.045,.02,day?blue:amber);}
    cylinder(9,4,-30,.12,8);cylinder(9,7.5,-30,.7,.55);ring(9,7.6,-30,.7,.05,violet,true);cylinder(9,9.5,-30,.045,4);
    sphere(6,.3,-29,1.6).scale.y=.35;
  }
  function stars() {
    const p=[];for(let i=0;i<500;i++){const a=i*2.39996,r=25+i%34;p.push(Math.cos(a)*r,12+i%29,Math.sin(a)*r);}
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));const m=new T.Points(geometry,new T.PointsMaterial({color:'#e5eeff',size:.065}));scene.add(m);animated.push(t=>{if(!reduced)m.rotation.y=t*.002;});
  }
  function arch(x,z,r=2,accent=gold) {
    const g=new T.Group();g.position.set(x,0,z);scene.add(g);
    const points=new T.EllipseCurve(0,2.5,r,r,0,Math.PI,false).getPoints(48).map(p=>new T.Vector3(p.x,p.y,0));
    const path=new T.CatmullRomCurve3([new T.Vector3(r,0,0),...points,new T.Vector3(-r,0,0)]);
    mesh(new T.TubeGeometry(path,80,.15,12,false),chrome,0,0,0,g);mesh(new T.TubeGeometry(path,80,.035,8,false),accent,0,0,.17,g);return g;
  }
  function tree(x,z,mat=green,y=0,scale=1) {const g=new T.Group();g.position.set(x,y,z);g.scale.setScalar(scale);scene.add(g);cylinder(0,.3,0,.4,.6,chrome,g);cylinder(0,1.4,0,.08,2,gold,g);for(let i=0;i<12;i++){const a=i*2.39996,r=.4+i%3*.18;sphere(Math.cos(a)*r,2.5+Math.sin(i*2)*.5,Math.sin(a)*r,.55,mat,g);}return g;}
  function waterfall(x,y,z,h=4) {for(let i=0;i<7;i++){const m=box(x+i*.12,y,z+Math.sin(i)*.08,.045,h,.035,blue);animated.push(t=>{m.scale.y=1+(reduced?0:Math.sin(t*2+i)*.035);});}}
  function diamond(x,y,z,size=.6) {const m=mesh(new T.OctahedronGeometry(size),chrome,x,y,z);animated.push(t=>{if(!reduced)m.rotation.y=t*.15;});return m;}
  function globe(x,y,z,r=1.6) {
    const g=new T.Group();g.position.set(x,y,z);scene.add(g);sphere(0,0,0,r,material('#06334c',.7,.2),g);
    for(let i=-3;i<=3;i++){const a=i*Math.PI/8;ring(0,Math.sin(a)*r,0,Math.cos(a)*r+.01,.012,blue,true,g);}
    for(let i=0;i<8;i++)ring(0,0,0,r+.015,.012,blue,false,g).rotation.y=i*Math.PI/8;
    for(let i=0;i<90;i++){const a=i*.32,l=Math.sin(i*1.7)*1.1;if(Math.sin(a*2)+Math.cos(l*3+a)<.2)continue;sphere(Math.cos(a)*Math.cos(l)*r,Math.sin(l)*r,Math.sin(a)*Math.cos(l)*r,.055,gold,g);}
    animated.push(t=>{if(!reduced)g.rotation.y=t*.06;});return g;
  }
  function shell(day=false) {floor(13,day?white:black);skyline(day);for(let i=-3;i<=3;i++){cylinder(i*3.6,3.6,-8,.13,7.2);box(i*3.6,3.6,-8,.04,7.2,.3,gold);}for(const r of[5.5,6,6.5]){ring(0,7.6,-1,r,.1,chrome,true);ring(0,7.49,-1,r-.15,.025,day?amber:blue,true);}for(const x of[-10,10]){tree(x,-5);tree(x,2);}}
  function sofa(x,z,a=0,mat=white) {const g=new T.Group();g.position.set(x,0,z);g.rotation.y=a;scene.add(g);box(0,.5,0,3.7,.55,1.25,mat,g);box(0,1.1,-.56,3.7,.9,.25,mat,g);for(const side of[-1,1])box(side*1.9,.85,0,.25,.8,1.4,mat,g);for(let i=-1;i<=1;i++)box(i*1.15,.82,.02,1.06,.12,1.05,mat,g);for(const x of[-1.5,1.5])for(const z of[-.4,.4])cylinder(x,.13,z,.06,.28,gold,g);return g;}
  function island(x,y,z,r=2,mat=green) {mesh(new T.ConeGeometry(r,r*1.6,7),black,x,y-r*.8,z);cylinder(x,y+.02,z,r,.15,mat);waterfall(x+r*.4,y-1.7,z+r*.6,3.5);}


  function approvedArmoredGuardian() {
    // The binary is bundled offline ONLY after build-time face/armour/signoff verification.
    // Without that file, the original Guardian remains the sole visible identity.
    // Separate private device-only route. This review model is explicitly
    // quarantined from the regular approved-asset importer and production
    // runtime; its real binary hash is checked by build.mjs at staging time.
    const internalHomeReview = window.STAAR_INTERNAL_HOME_REVIEW === true && Boolean(window.ReactNativeWebView);
    const internalQaRoute = !guardianPresentation && window.STAAR_GUARDIAN_QA === true;
    const internal=(world==='hub'||roomGuardian) && (internalQaRoute || internalHomeReview) &&
      window.STAAR_PRIVATE_GUARDIAN_QA_MODEL?.schema==='staar-b250-private-internal-iphone-qa-v1' &&
      window.STAAR_PRIVATE_GUARDIAN_QA_MODEL?.internalQaOnly===true &&
      window.STAAR_PRIVATE_GUARDIAN_QA_MODEL?.productionApproved===false &&
      window.STAAR_PRIVATE_GUARDIAN_QA_MODEL?.physicalIphoneCertified===false
        ? window.STAAR_PRIVATE_GUARDIAN_QA_MODEL : null;
    const build127Guardian=!readOnly && (world==='hub'||roomGuardian) &&
      window.STAAR_BUILD127_GUARDIAN?.schema==='staar-build127-guardian-review-v1' &&
      // B255 winged, or Guardian v2 pearl-gold (no wings) when the owner's v2 key is configured for the build
      (window.STAAR_BUILD127_GUARDIAN?.key==='guardian-b255-winged' &&
        window.STAAR_BUILD127_GUARDIAN?.modelSha256==='15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa' ||
       window.STAAR_BUILD127_GUARDIAN?.key==='guardian-v2-pearl-gold' && window.STAAR_BUILD127_GUARDIAN?.wingless===true &&
        window.STAAR_BUILD127_GUARDIAN?.modelSha256==='d57d05c0bef7322a4e2fa786664d8a9c8ab0161985039d42aa02ecccf254f491') &&
      window.STAAR_BUILD127_GUARDIAN?.sourceImageSha256==='d7f18158a91778a7f3ce97c7326b1c75afefdc792c77ab02c4fead0e3ffa659c' &&
      window.STAAR_BUILD127_GUARDIAN?.internalQaOnly===true &&
      window.STAAR_BUILD127_GUARDIAN?.productionApproved===false &&
      window.STAAR_BUILD127_GUARDIAN?.physicalIphoneCertified===false
        ? window.STAAR_BUILD127_GUARDIAN : null;
    const fit=window.STAAR_LOCAL_WINGED_GUARDIAN_QA;
    const legacyWingedQa=(world==='hub'||roomGuardian) && fit?.schema==='staar-winged-fit-v1' && fit.internalQaOnly===true &&
      fit.productionApproved===false && fit.physicalIphoneCertified===false &&
      (fit.localOnly===true ? window.STAAR_GUARDIAN_QA===true : fit.localOnly===false && Boolean(internal) && internalHomeReview)
      ? fit : null;
    const wingedQa=build127Guardian??legacyWingedQa;
    const asset=wingedQa??internal??window.STAAR_APPROVED_GUARDIAN_MODEL;
    const unavailable = (reason = 'model-unavailable') => {
      if (disposed) return;
      if (guardianPresentation || window.STAAR_GUARDIAN_QA === true) report('guardian-unavailable', {reason});
      else if (world === 'hub' || window.STAAR_BUILD127_GUARDIAN) report('guardian-unavailable', {reason});
      // Owner direction (24 Nov 2026): no placeholder shapes. Without a model the
      // hub keeps its pedestal, crown and light beam, and never shows a stand-in.
      if (immersiveHub && hubLoopReady) requestDraw();
    };
    if (!asset?.glbBase64 || asset.sourceImageSha256!=='d7f18158a91778a7f3ce97c7326b1c75afefdc792c77ab02c4fead0e3ffa659c') {
      // Never substitute a different person's image or a stand-in figure.
      unavailable('guardian-asset-missing'); return;
    }
    const parseLocalGlb=base64=>{
      const decoded=atob(base64);
      const bytes=new Uint8Array(decoded.length);
      for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
      return offlineGltfLoader().parseAsync(bytes.buffer,'');
    };
    let guardian, donor;
    let guardianParsed = false;
    Promise.resolve().then(() => parseLocalGlb(asset.glbBase64)).then(async model=>{
        guardianParsed = true;
        if(!model?.scene){unavailable('guardian-scene-missing');return;}
        guardian=model.scene;
        if(disposed){disposeModel(guardian);return;}
        let faceRoot=guardian, wingPose;
        // B254: the face is already retargeted inside the file (verified offline fit), so there is no donor,
        // no runtime fitting, and the speech rig hash is the SHA-256 of these exact bytes.
        const prefitted=wingedQa?.prefittedFace===true;
        if(wingedQa){
          // v2 local study has no wings: keep the walk, skip the wing pose
          wingPose=wingedQa.wingless===true?null:createPrivateWingPose(guardian,model.animations);
          if(!prefitted){
            donor=(await parseLocalGlb(wingedQa.faceGlbBase64??internal?.glbBase64)).scene;
            if(disposed){disposeModel(guardian);disposeModel(donor);return;}
            faceRoot=mountPrivateSpeakingFace(guardian,donor);
          }
        }
        // Build242 repair acceptance: full-body neck must truly carry the protected
        // head skin. Do not show a frozen head, disable two-sided face rendering,
        // or retain zero-scale legacy silver/chrome armour in the live scene.
        // v2 local study has no speaking face yet (no visemes): local QA shows body + walk only, never production
        const integrity=wingedQa&&(!prefitted||wingedQa.wingless===true&&(wingedQa.localOnly===true||wingedQa.key==='guardian-v2-pearl-gold'))?null:inspectGuardianRigIntegrity(guardian,{detachHiddenLegacy:true});
        if(integrity && !integrity.valid){disposeModel(guardian);unavailable(integrity.reason);return;}
        // V4 private visual study only: retain the exact source GLB and its hash.
        // Correct the misleading pale titanium material values without touching the face,
        // skeleton, textures, animation clips or production-approved rendering path.
        if (internal && immersiveHub) {
          const palette = {
            B229_VARIANT_black_titanium_no_silver: [0x232832, .88, .27],
            B247_Layered_Forged_Chrome_CINEMATIC_CHROME: [0x252a33, .86, .25],
            B247_Titanium_Secondary_CINEMATIC_CHROME: [0x363d49, .82, .32],
            B229_mirror_chrome_armor: [0x292e37, .9, .22],
            B229_gold_light_trim: [0xcda650, .85, .25],
            B229_polished_gold: [0xd9b15d, .9, .24],
            B247_Laser_Gold_Channels_CINEMATIC_CHROME: [0xd5ac55, .9, .24],
            B247_Cinematic_Amber_Lightline_CINEMATIC_CHROME: [0xe5a44c, .55, .25],
          };
          const revised = new Map();
          guardian.traverse(node => {
            if (!node.isMesh || !node.material) return;
            const recolor = material => {
              if (!Object.prototype.hasOwnProperty.call(palette, material.name)) return material;
              if (revised.has(material)) return revised.get(material);
              const [color, metalness, roughness] = palette[material.name];
              const copy = material.clone();
              copy.color.setHex(color); copy.metalness = metalness; copy.roughness = roughness;
              if (copy.emissive) copy.emissive.multiplyScalar(.12);
              copy.envMapIntensity = .85; copy.needsUpdate = true;
              revised.set(material, copy); return copy;
            };
            node.material = Array.isArray(node.material) ? node.material.map(recolor) : recolor(node.material);
          });
        }

        // Preserve existing Y-up models and never guess an unspecified axis.
        const upAxis=model.parser?.json?.extras?.STAAR_Guardian_Coordinates?.upAxis;
        if(upAxis==='Z')guardian.rotation.x=-Math.PI/2;
        else if(upAxis && upAxis!=='Y'){disposeModel(guardian);unavailable();return;}
        const bounds=new T.Box3();
        if(wingedQa){
          // The donor's hidden body and the hidden original helmet must not
          // affect the live character's contact point or camera framing.
          guardian.updateMatrixWorld(true);
          guardian.traverseVisible(node=>{if(node.isMesh)bounds.expandByObject(node,true);});
        }else bounds.setFromObject(guardian);
        const dimensions=bounds.getSize(new T.Vector3());
        if(!Number.isFinite(dimensions.y)||dimensions.y<=.01||dimensions.y>10000){disposeModel(guardian);unavailable('guardian-bounds');return;}
        const standHeight=roomGuardian&&walkableWorld ? WALKABLE_ROOM_GUARDIAN_M*walkableWorld.scale : (internal && immersiveHub ? 3.15 : HEROIC_GUARDIAN_M);
        const scale=Math.min(standHeight/dimensions.y,4.5*(standHeight/HEROIC_GUARDIAN_M)/Math.max(dimensions.x,dimensions.z,.1));
        if(roomGuardian)roomGuardianBodyRadius=HEROIC_BODY_RADIUS*standHeight/HEROIC_GUARDIAN_M;
        guardian.scale.setScalar(scale);
        // Centre approved full armour above the existing Guardian plinth, never crop the emblem.
        const centre=bounds.getCenter(new T.Vector3());
        guardian.position.set(-centre.x*scale,.6-bounds.min.y*scale,1.5-centre.z*scale);
        // Immersive hub: stand on the centre of the portal ring, feet on the stage top.
        // Rooms: the same mid-feet point is what lands on the room's floor or plinth.
        let anchor=centre;
        if (immersiveHub || roomGuardian) {
          if(wingedQa){
            const feet=['L','R'].map(side=>guardian.getObjectByName('B230_QA_Joint_Foot_'+side));
            // Positions are still in unscaled rig space: getWorldPosition after
            // the common scale/offset has been applied would count it twice.
            if(feet.every(foot=>foot?.isBone)){
              guardian.position.set(0,0,0);guardian.scale.setScalar(1);
              anchor=feet[0].getWorldPosition(new T.Vector3()).lerp(feet[1].getWorldPosition(new T.Vector3()),.5);
              guardian.scale.setScalar(scale);
            }
          }
          if (immersiveHub) guardian.position.set(-anchor.x*scale,HUB_STAGE_TOP-bounds.min.y*scale,-anchor.z*scale);
          else guardian.position.set(-anchor.x*scale,-bounds.min.y*scale,-anchor.z*scale);
        }
        if (guardianPresentation) {
          const flight = new T.Group();
          scene.add(flight);
          flight.add(guardian);
          if (reduced) {
            wingPose?.(true,1);
            guardianArrivalPending = true;
          } else {
            presentationFlightActive = true;
            const arrivalPath = guardianArrivalSpline(true);
            const flightDuration = 2.1, settleDuration = .6;
            let startFlight;
            // Build the pose in Guardian's facing frame, independent of bone roll.
            flight.updateMatrixWorld(true);
            const flightJoints = [
              ['Chest', .12, 0, 0],
              ['UpperArm_L', -1.28, -.28, -.22], ['UpperArm_R', -.72, .55, .30],
              ['Forearm_L', -.20, 0, -.10], ['Forearm_R', -.42, 0, .16],
              ['Hand_L', .12, -.03, -.06], ['Hand_R', .18, .06, .10],
              ['Thigh_L', .20, 0, 0], ['Thigh_R', .29, 0, 0],
              ['Calf_L', -.23, 0, 0], ['Calf_R', -.31, 0, 0],
            ].flatMap(([name, pitch, spread, steer]) => {
              const joint = guardian.getObjectByName('B230_QA_Joint_' + name);
              if (!joint?.isBone) return [];
              const inverseRest = joint.getWorldQuaternion(new T.Quaternion()).invert();
              return [{ joint, pitch, spread, steer, rest: joint.quaternion.clone(),
                pitchAxis: new T.Vector3(1, 0, 0).applyQuaternion(inverseRest),
                spreadAxis: new T.Vector3(0, 0, 1).applyQuaternion(inverseRest) }];
            });
            const flightPose = new T.Quaternion();
            arrivalPath.getPointAt(0,flight.position);
            animated.push(time => {
              startFlight ??= time;
              const elapsed = time - startFlight;
              const progress = Math.min(elapsed / flightDuration,1);
              if (presentationFlightActive && progress < 1) {
                wingPose?.(false,progress);
                arrivalPath.getPointAt(guardianFlightDistance(progress),flight.position);
                const bank = Math.sin(Math.PI * progress) * (1 - progress);
                flight.rotation.set(.16 * bank,-.32 * bank,.38 * bank);
                const poseWeight = 1 - T.MathUtils.smoothstep(progress,.66,1);
                const steering = Math.sin(progress * Math.PI * 2);
                for (const {joint,pitch,spread,steer,rest,pitchAxis,spreadAxis} of flightJoints) {
                  joint.quaternion.copy(rest)
                    .multiply(flightPose.setFromAxisAngle(pitchAxis,pitch * poseWeight))
                    .multiply(flightPose.setFromAxisAngle(spreadAxis,(spread + steer * steering) * poseWeight));
                }
                return;
              }
              const timeSinceLanding = elapsed - flightDuration;
              if (presentationFlightActive) {
                const settle = Math.min(timeSinceLanding / settleDuration,1);
                flight.position.set(0,0,0);
                flight.rotation.set(0,0,0);
                wingPose?.(true,settle);
                for (const {joint,rest} of flightJoints) joint.quaternion.copy(rest);
                if (settle < 1) return;
                presentationFlightActive = false;
                guardianArrivalPending = true;
              }
              const hoverTime = Math.max(0,timeSinceLanding - settleDuration);
              const hoverBlend = Math.min(hoverTime,1);
              flight.position.y = hoverBlend * .045 * Math.sin(hoverTime * 2.2);
              flight.rotation.y = hoverBlend * .035 * Math.sin(hoverTime * 1.1);
            });
          }
        } else if (immersiveHub && hubStage) {
          // In the hub the stage mount turns with the camera, so the Guardian keeps
          // facing the viewer. He flies in and lands on the pedestal (hubGuardianArrival).
          const flight = new T.Group(); hubStage.mount.add(flight); flight.add(guardian);
          hubGuardianFlight = {flight, guardian, active: !reduced, wingPose};
        } else if (roomGuardian) {
          // Find his spot in this room's own geometry, then he walks in to it through a portal (roomGuardianArrival; B277: no flight in the rooms for now).
          const footprint=Math.max(dimensions.x,dimensions.z)*scale*.5;
          const spot=exactWalk?exactRoomGuardianSpot(footprint,dimensions.y*scale):roomGuardianSpot(footprint,walkableWorld?dimensions.y*scale:undefined);
          if(!spot){disposeModel(guardian);unavailable('no-standing-spot-in-room');return;}
          const mount=new T.Group();mount.position.set(spot.x,spot.y,spot.z);
          mount.rotation.y=Math.atan2(spot.viewPosition.x-spot.x,spot.viewPosition.z-spot.z);
          const flight=new T.Group();mount.add(flight);flight.add(guardian);scene.add(mount);
          roomGuardianFlight={flight,guardian,active:!reduced,wingPose,mount,spot,footprint};
          roomLightRig(roomGuardianFlight);
        } else {
          scene.add(guardian);
        }
        const bodyMotion = createModelMotion(guardian,model.animations,{guardian:true,reducedMotion:reduced});
        const flightOwnsPose = () => presentationFlightActive || hubGuardianFlight?.active === true || roomGuardianFlight?.active === true;
        modelMotions.push({
          update(delta,visible) {
            if (!flightOwnsPose() && guardianLocomotion?.snapshot().phase === 'idle') bodyMotion.update(delta,visible);
          },
          dispose: () => bodyMotion.dispose(),
        });
        // The internal branch is source-hash pinned but NEVER an Apple
        // release approval. The ordinary production branch still accepts
        // only the independent release-receipt-checked Guardian asset.
        // B254 root motion: walking / running moves him by exactly the stride his planted foot covers.
        // B255: the planted-foot anchor removes what root motion cannot know about (cross-fades), and he brakes
        // early enough that the stride-matched stop ends inside his free space: the pedestal rim in the hub,
        // the clear floor around his spot in a room. The hard limit is only a backstop.
        const home=guardian.position.clone();
        // Each walk leg has an allowed length: to the pedestal rim in the hub, to the end of the clear floor along
        // his heading in a room (measured from his spot through the room's own geometry).
        const hubRim=1.35;
        let stopAtRim=false, leg=null, lastLeg=null, clampedMeters=0, travelAllowed=null;
        const startLeg=()=>{
          const yaw=guardian.rotation.y, dx=Math.sin(yaw), dz=Math.cos(yaw);
          const ox=guardian.position.x-home.x, oz=guardian.position.z-home.z;
          let allowed;
          if(roomGuardianFlight){
            const theta=yaw+roomGuardianFlight.mount.rotation.y, off=Math.hypot(ox,oz);
            allowed=Math.max(0,(off>.05?off:0)+roomGuardianFlight.spot.freeRunAt(theta)-.2);
            // B257: the walker is in the room too. His leg ends before their capsule (30 cm to spare).
            const walker=walkController?.body?.();
            if(walker){
              const g=guardian.getWorldPosition(new T.Vector3()),wx=Math.sin(theta),wz=Math.cos(theta);
              const rx=walker.x-g.x,rz=walker.z-g.z,along=rx*wx+rz*wz,across=Math.abs(rx*wz-rz*wx);
              const keep=roomGuardianBodyRadius+walker.radius+.3;
              if(along>0&&across<keep)allowed=Math.min(allowed,Math.max(0,along-Math.sqrt(keep*keep-across*across)));
            }
          }else{
            // ray from his position along his heading to the rim circle around the mark
            const b=ox*dx+oz*dz, c=ox*ox+oz*oz-hubRim*hubRim;
            allowed=Math.max(0,-b+Math.sqrt(Math.max(0,b*b-c)));
          }
          if(travelAllowed!==null)allowed=travelAllowed; // B266 portal travel: he walks a measured distance
          leg={x:guardian.position.x,z:guardian.position.z,dx,dz,allowed};
        };
        const legTravel=()=>leg?(guardian.position.x-leg.x)*leg.dx+(guardian.position.z-leg.z)*leg.dz:0;
        const limit=roomGuardianFlight?Math.max(...roomGuardianFlight.spot.freeRun):hubRim;
        const rootMotion=readRootMotion(model.parser?.json?.extras);
        // exact remaining travel if he stops now (rig metres from the clips' root-motion curves) + 15 cm for the
        // planted-foot anchor and the settle, in scene units
        // The stop is stride-matched, so the last chance to stop is the last stop entry that still fits: brake as soon as
        // carrying on to the NEXT entry (one more stride) would no longer fit.
        const stride=gait=>{const c=rootMotion?.get(gait==='run'?'RUN_IN_PLACE_BODY_QA':'WALK_IN_PLACE_BODY_QA');return c?Math.abs(c.forward.at(-1)-c.forward[0]):0;};
        const brakeMeters=mode=>((guardianLocomotion?.stoppingDistance()??0)+stride(mode)+.35)*guardian.scale.x;
        let footMesh=null;
        guardian.traverse(node=>{if(node.isSkinnedMesh&&node.skeleton?.bones.some(b=>b.name==='B230_QA_Joint_Foot_L'))footMesh??=node;});
        const footBones=['B230_QA_Joint_Foot_L','B230_QA_Joint_Foot_R'];
        const groundGuard=rootMotion&&footMesh?createFootGroundGuard(guardian,footMesh,footBones):null;
        const plantAnchor=rootMotion&&footMesh?createFootPlantAnchor(guardian,footMesh,footBones):null;
        // B269/B271 are verified on the local Guardian v2 study only; the approved asset keeps its own motion until it is
        // checked on that asset (owner review)
        const v2Study=Boolean(model.parser?.json?.extras?.STAAR_Guardian_V2);
        const gaitFrame=v2Study?(roomGuardianFlight?.flight??hubGuardianFlight?.flight??null):null;
        const clipJoints=new Set((model.animations||[]).flatMap(c=>c.tracks.filter(t=>t.name.endsWith('.quaternion')).map(t=>t.name.slice(0,-11))));
        guardianArmRelax=gaitFrame?armRelax(guardian,gaitFrame):null;
        guardianGait=gaitFrame?createGuardianGait(guardian,gaitFrame,{reducedMotion:reduced,animated:clipJoints,relax:guardianArmRelax??undefined}):null;
        // B271 prototype regalia (fur mantle, cape, soft light), only on the local Guardian v2 study, never the approved asset
        guardianRegalia=v2Study&&gaitFrame?createGuardianRegalia(guardian,{reducedMotion:reduced}):null;
        if(guardianRegalia?.ready)modelMotions.push({update:(d,v)=>{if(v!==false)guardianRegalia.update(d);},dispose:()=>guardianRegalia.dispose()});
        guardianLocomotion=createGuardianLocomotion(guardian,model.animations,
          {approvedAsset:true,reducedMotion:reduced,rootMotion,groundGuard,plantAnchor,poseLayer:guardianGait,onRootMotion:(dRight,dForward)=>{
            const k=guardian.scale.x, yaw=guardian.rotation.y;
            const dx=(dForward*Math.sin(yaw)+dRight*Math.cos(yaw))*k, dz=(dForward*Math.cos(yaw)-dRight*Math.sin(yaw))*k;
            guardian.position.x+=dx; guardian.position.z+=dz;
            const mode=guardianLocomotion?.snapshot().mode;
            if((mode==='walk'||mode==='run')&&!leg)startLeg();
            // the remaining stride + the stop (+ two frames at this pace) would leave the free space: stop now
            if(travelAllowed===null&&(mode==='walk'||mode==='run')&&legTravel()+brakeMeters(mode)+2*Math.hypot(dx,dz)>leg.allowed)stopAtRim=true;
          }});
        // a QA walk / run starts only if the whole start-stride-stop fits in his free space along that heading
        const legFits=gait=>{startLeg();const need=guardianLocomotion?.minimumStoppingDistance(gait);
          return need===null?{fits:true}:{fits:leg.allowed>=(need+.35)*guardian.scale.x,needed:(need+.35)*guardian.scale.x,available:leg.allowed};};
        guardianFaceHome={guardian,home,startLeg,legFits,cancelLeg:()=>{leg=null;},room:roomGuardianFlight,rootMotion,setTravelAllowed:v=>{travelAllowed=v;leg=null;}};
        if(guardianDeviceQa&&footMesh){
          // Device QA only: the lowest skinned foot point against the surface he was placed on.
          const fv=[],pa=footMesh.geometry.attributes.position,si=footMesh.geometry.attributes.skinIndex,sw=footMesh.geometry.attributes.skinWeight;
          const fb=footBones.map(n=>footMesh.skeleton.bones.findIndex(b=>b.name===n));
          for(let i=0;i<pa.count;i++){let w=0;for(let k=0;k<4;k++)if(fb.includes(si.getComponent(i,k)))w+=sw.getComponent(i,k);if(w>.5)fv.push(i);}
          const p=new T.Vector3(),w=new T.Vector3();
          guardianPlacementQa=()=>{
            scene.updateMatrixWorld(true);let low=Infinity;
            for(const i of fv){p.fromBufferAttribute(pa,i);footMesh.applyBoneTransform(i,p);p.applyMatrix4(footMesh.matrixWorld);if(p.y<low)low=p.y;}
            guardian.getWorldPosition(w);const spot=roomGuardianFlight?.spot;
            const view=w.clone().setY(w.y+1.8).project(camera),inView=Math.abs(view.x)<=1&&Math.abs(view.y)<=1&&view.z<1;
            return {room:world+(singles?'-singles':''),support:spot?.support??(immersiveHub?'hub-stage':'scene'),
              surfaceY:spot?spot.y:immersiveHub?HUB_STAGE_TOP:null,lowestFootY:low,
              footToSurface:spot?low-spot.y:immersiveHub?low-HUB_STAGE_TOP:null,clearance:spot?.clearance??null,limit,
              footprint:spot?.footprint??null,freeRun:spot?.freeRun??null,hiddenBodyPoints:spot?.hiddenPoints??null,coveredControls:spot?.coveredControls??null,walkHeading:spot?.walkHeading??null,leg:leg?{allowed:leg.allowed,travelled:legTravel()}:lastLeg,backstopClampMeters:clampedMeters,
              spot:spot?[spot.x,spot.y,spot.z]:null,guardianWorld:[w.x,w.y,w.z],inView,yaw:guardian.rotation.y,offsetFromMark:Math.hypot(guardian.position.x-home.x,guardian.position.z-home.z),
              height:new T.Box3().setFromObject(guardian).getSize(new T.Vector3()).y,locomotion:guardianLocomotion?.snapshot()??null,gait:guardianGait?.snapshot()??null,regalia:guardianRegalia?.snapshot()??null,
              floorLevel:spot?.floorLevel??null,bodyRadius:roomGuardianBodyRadius,walkableWorldScale:walkableWorld?.scale??null,worldFileMounted:previewWorldObjects.length>0&&previewWorldObjects.every(o=>!o.visible)};
          };
        }
        modelMotions.push({
          update(delta,visible){
            guardianLocomotion.update(delta,visible);
            // backstop only: never past the end of his free space (the anchor is re-seated so it does not push back)
            if(leg){const over=legTravel()-leg.allowed;if(over>0){guardian.position.x-=leg.dx*over;guardian.position.z-=leg.dz*over;plantAnchor?.reset();clampedMeters=Math.max(clampedMeters,over);}}
            if(leg&&guardianLocomotion.snapshot().phase==='idle'){lastLeg={allowed:leg.allowed,travelled:legTravel()};leg=null;}
            if(stopAtRim){stopAtRim=false;guardianLocomotion.setMode('idle');report('guardian-locomotion-qa',{accepted:true,mode:'idle',reason:immersiveHub?'stage-rim':'room-clearance'});}
          },
          dispose:()=>guardianLocomotion.dispose(),
        });
        // The head controller is bound to the exact same release-gated GLB,
        // without any writes to the approved face meshes, jaw or viseme curves.
        guardianHeadTracking=createGuardianHeadTracking(guardian,
          {approvedAsset:true,reducedMotion:reduced});
        modelMotions.push(guardianHeadTracking);
        if (roomGuardianFlight) {
          const idle=createGuardianIdle(guardian,roomGuardianFlight.flight,{reducedMotion:reduced,relax:guardianArmRelax,
            busy:()=>flightOwnsPose()||bodyMotion.actionCount>0||guardianLocomotion?.snapshot().phase!=='idle'});
          modelMotions.push(idle);
          roomGuardianArrival();
        }
        if (hubGuardianFlight) {
          // Breathing and weight shift whenever no clip or flight pose owns the body.
          const idle=createGuardianIdle(guardian,hubGuardianFlight.flight,{reducedMotion:reduced,relax:guardianArmRelax,
            busy:()=>flightOwnsPose()||bodyMotion.actionCount>0||guardianLocomotion?.snapshot().phase!=='idle'});
          modelMotions.push(idle);
          hubGuardianArrival();
        }
        const guardianRigSha=asset.rigModelSha256??asset.modelSha256;
        guardianFaceMotion=createApprovedGuardianFaceMotion(faceRoot,{
          rigSha256:guardianRigSha,expectedRigSha256:guardianRigSha});
        // Only the exact build-time receipt-checked Guardian GLB can signal
        // readiness. 2D stills and the known rejected 3D models never do.
        guardianFaceMotion.mute();
        if(internal && guardianPresentation){
          document.querySelector('#title').textContent='GUARDIAN · PRIVATE IPHONE QA';
          document.querySelector('#status').textContent='REVIEW ONLY · NOT A RELEASED 3D GUARDIAN';
        }
        if(guardianFaceMotion.readyForPlayback){
          mountedGuardianFaceSha256=guardianRigSha;
          guardianDeviceQa?.modelReady(guardianRigSha);
          // Bind geometry diagnostics only inside the internal iPhone QA run.
          // A private review-only GLB still cannot pass the asset importer.
          if(guardianDeviceQa && !wingedQa)guardianNeckPoseQa=createGuardianNeckPoseProbe(guardian,
            {approvedAsset:true});
          report('guardian-face-ready',{modelSha256:guardianRigSha});
        }
        if (guardianPresentation && !guardianFaceMotion.readyForPlayback) report('guardian-unavailable');
        requestDraw();
      }).catch(error=>{
        if(window.STAAR_GUARDIAN_QA===true)report('guardian-load-error',{message:String(error?.message??error).slice(0,300),stack:String(error?.stack??'').slice(0,600)});
        if(guardian){guardian.removeFromParent();disposeModel(guardian);}
        if(donor && !donor.parent)disposeModel(donor);
        unavailable(guardianParsed ? 'guardian-mount' : 'guardian-glb-parse');
      });
  }
  function hub() {
    if (guardianPresentation) {
      camera.position.set(0,3,9); controls.target.set(0,2.65,1.5);
      controls.enabled=false; approvedArmoredGuardian(); return;
    }
    // Immersive portal ring. OrbitControls stays off: the hub rig owns the camera.
    controls.enabled = false;
    const procedural = [hubSky(), hubStars(), ...hubSkyline()];
    const water = hubWater();
    hubPhotoBackdrop(procedural, water);
    const floorRef = hubPlatform();
    const cards = ids.some(id => typeof window.STAAR_PORTAL_ARTWORK?.[id] === 'string');
    const rings = {
      floor: hubEnergyRing(HUB_RING, .035, '#e9cf98', .022, .14, 30, .22),
      halo: hubEnergyRing(HUB_RING, cards ? HUB_CARD.lift + HUB_CARD.height + .75 : HUB_PORTAL.lift + HUB_PORTAL.h + HUB_PORTAL.rim + .8, '#fff0cc', .03, .17, 20, -.16),
    };
    if (cards) rings.halo.group.visible = false; // at card height it would slice the skyline at eye level
    else {
      const haloChrome = new T.Mesh(new T.TorusGeometry(HUB_RING + .26, .05, 10, 220), hubChrome);
      haloChrome.rotation.x = Math.PI / 2; haloChrome.position.y = rings.halo.group.position.y; scene.add(haloChrome);
    }
    hubStageBuild();
    hubBuildPortals(floorRef);
    hubBloom = createHubBloom();
    scene.add(hubMotes(520, 13, 9, '#f1e3c0', {rise: .16, size: .75}));
    approvedArmoredGuardian();
    hubFrame();
    const ui = hubInterface();
    hubRig = createHubRig(ui, floorRef, rings);
    ui.bind(hubRig);
    hubRig.update(0);
    if (window.STAAR_FLIGHT_QA === true) { // render/QA only, never set in the shipped scene: a plain stand-in figure (built by
      // the QA page with this bundle's three) flies the power flight when no reviewed Guardian model can be loaded
      window.__staarFlightStandIn = build => {
        if (hubGuardianFlight || disposed) return false;
        const guardian = build(T, {standHeight: 3.15, floorY: HUB_STAGE_TOP}), flight = new T.Group();
        hubStage.mount.add(flight); flight.add(guardian);
        hubGuardianFlight = {flight, guardian, active: false, wingPose: null}; hubGuardianArrival(); return true;
      };
    }
  }

  // ───────────────────────────── Immersive Portal Hub ─────────────────────────────
  // Ten portals float on a ring around the Guardian stage. Each portal is its
  // approved illustration (hub-art/*.webp) on a floating card over a chrome
  // pedestal; without a card it falls back to a procedural chrome arch. The
  // approved Toronto skyline photo is scene.background, pinned to the horizon.
  // The camera stays just inside the ring and always looks at the stage, so the
  // focused portal rises behind the Guardian while its neighbours peek in from the
  // screen edges. Swipe to turn the ring, tap a side portal to bring it round, tap
  // the centred portal (or its caption) to enter. Every animation is time-based and
  // collapses to static framing and instant moves under Reduce Motion.
  // Glow comes from additive shaders everywhere, plus a subtle UnrealBloom pass on
  // phone-sized screens (see createHubBloom).
  const HUB_RING = 10.6, HUB_STEP = Math.PI * 2 / ids.length;
  const HUB_CAM = {dist: 7.4, height: 5.4, lookY: 2.55, minDist: 6.3, maxDist: 8.8};
  const HUB_PORTAL = {w: 3.3, h: 4.7, rim: .24, lift: 1.12}; // procedural fallback arch
  const HUB_CARD = {height: 4.3, lift: 1.05, proxyWidth: 5.6};  // approved portal illustrations
  const HUB_STAGE_TOP = .6, HUB_INTRO_SECONDS = 3.6;
  const HUB_DOWNTOWN = Math.atan2(-.17, -1); // CN Tower bearing: just behind the first portal
  const HUB_FONT = '-apple-system, "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif';
  const HUB_ACCENTS = {
    home: ['#bfe6ff', '#f0d49a'], work: ['#46a8ff', '#a7e3ff'], creativity: ['#a47dff', '#ff9fe0'],
    wellbeing: ['#35dcc8', '#c6fbff'], relationships: ['#ff4878', '#ffc0a6'], events: ['#ffab45', '#b48cff'],
    style: ['#efe9df', '#c9d6ff'], staarverse: ['#cf63ff', '#5cd2ff'], staarsonic: ['#ffb347', '#ff6f3c'],
    diggitstaar: ['#76d4ff', '#f0d49a'],
  };
  const hubTime = {value: 2.4}, hubPointScale = {value: 700}, hubPixelRatio = {value: 1};
  const hubPortals = [], hubProxies = [];
  const hubChrome = new T.MeshStandardMaterial({color: '#e2e7ef', metalness: 1, roughness: .13, envMapIntensity: 1.25});
  const hubGold = new T.MeshStandardMaterial({color: '#d9ad63', metalness: 1, roughness: .2, envMapIntensity: 1.3});
  const hubGoldTrim = new T.MeshStandardMaterial({color: '#e4ba6e', metalness: 1, roughness: .16, emissive: '#5a3c12', emissiveIntensity: .4});
  const hubWrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const hubHash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const hubClamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const hubSmooth = (a, b, x) => { const k = hubClamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const hubEase = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const hubEaseOut = x => 1 - Math.pow(1 - x, 3);
  const hubAdditive = {transparent: true, depthWrite: false, blending: T.AdditiveBlending};
  const HUB_GLSL = `
    float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
    float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash12(i),hash12(i+vec2(1.,0.)),f.x),mix(hash12(i+vec2(0.,1.)),hash12(i+vec2(1.,1.)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*vnoise(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return v;}
    float archSdf(vec2 p,float w,float h){float r=w*.5,cy=h-r;
      if(p.y>cy)return length(p-vec2(0.,cy))-r;return max(abs(p.x)-r,-p.y);}
  `;
  const HUB_VERTEX = `varying vec2 vPos;varying vec2 vUv;varying vec3 vWorld;varying vec3 vN;varying vec3 vV;
    void main(){vPos=position.xy;vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;
      vec4 mv=viewMatrix*w;vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`;
  // Hub shaders are authored in display (sRGB) colour. hubOutput converts to linear
  // and appends three's tone-mapping and colour-space chunks, so every hub material
  // looks the same drawn straight to the screen or through the bloom pipeline.
  const hubOutput = fragment => fragment.replace(/}\s*$/,
    'gl_FragColor.rgb=pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.2));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}');
  const hubShader = (fragment, uniforms = {}, options = {}) => new T.ShaderMaterial({
    vertexShader: options.vertexShader || HUB_VERTEX, fragmentShader: hubOutput(HUB_GLSL + 'uniform float uTime;' + fragment),
    uniforms: {uTime: hubTime, ...uniforms}, ...(options.material || {}),
  });

  function hubEnvironment() {
    // Reflection environment for chrome and gold: night sky, warm Toronto horizon
    // and a few studio softboxes, prefiltered once with PMREM.
    const envScene = new T.Scene();
    envScene.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.ShaderMaterial({side: T.BackSide,
      vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec3 vD;void main(){float y=vD.y;vec3 c=mix(vec3(.05,.055,.09),vec3(.008,.01,.02),smoothstep(0.,.9,y));'+
        'c+=vec3(.62,.46,.32)*exp(-abs(y)*10.);c+=vec3(.2,.2,.26)*exp(-abs(y-.18)*5.)*.6;c=mix(c,vec3(.02,.02,.03),smoothstep(0.,-.4,y));gl_FragColor=vec4(c,1.);}'})));
    for (const [w, h, color, gain, x, y, z] of [
      [9, 2.2, '#ffffff', 4.5, 0, 12, 2], [7, .7, '#ffd59a', 3.2, -10, 2.2, -6], [7, .7, '#ffd59a', 3.2, 10, 2.2, 6],
      [2.6, 5, '#d8eeff', 2.4, 11, 3, -4], [2.6, 5, '#ffffff', 2.0, -11, 3, 4], [14, .35, '#fff4dc', 3, 0, .6, -12],
      [5, 5, '#ffffff', 1.4, 0, 6, 12]]) {
      const softbox = new T.Mesh(new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({color: new T.Color(color).multiplyScalar(gain), side: T.DoubleSide}));
      softbox.position.set(x, y, z); softbox.lookAt(0, 0, 0); envScene.add(softbox);
    }
    const generator = new T.PMREMGenerator(renderer), target = generator.fromScene(envScene, .02);
    generator.dispose();
    envScene.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
    return target;
  }

  const hubBuffer = new T.Vector2();
  function hubFrame() {
    // Portrait phones are narrow: hold roughly 46° of horizontal view so the focused
    // portal, the Guardian and both neighbours fit, within a 50–80° vertical FOV.
    const fov = 2 * Math.atan(Math.tan(T.MathUtils.degToRad(46) / 2) / (camera.aspect || 1));
    camera.fov = hubClamp(T.MathUtils.radToDeg(fov), 50, 80);
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(hubBuffer);
    hubPointScale.value = hubBuffer.y / (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2));
    hubPixelRatio.value = renderer.getPixelRatio();
  }

  function hubCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  function hubTexture(c) {
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
  }
  function hubRoundRect(x, left, top, w, h, r) {
    x.beginPath(); x.moveTo(left + r, top);
    x.arcTo(left + w, top, left + w, top + h, r); x.arcTo(left + w, top + h, left, top + h, r);
    x.arcTo(left, top + h, left, top, r); x.arcTo(left, top, left + w, top, r); x.closePath();
  }
  // Canvas letterSpacing is missing on older iOS, so space glyphs by hand.
  function hubSpaced(x, label, cx, cy, spacing, draw = true) {
    const chars = [...label], widths = chars.map(ch => x.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    if (draw) { let px = cx - total / 2; chars.forEach((ch, i) => { x.fillText(ch, px, cy); px += widths[i] + spacing; }); }
    return total;
  }
  function hubNameplateTexture(label, accent) {
    const [c, x] = hubCanvas(1024, 208);
    hubRoundRect(x, 14, 14, 996, 180, 90);
    const fill = x.createLinearGradient(0, 14, 0, 194);
    fill.addColorStop(0, '#22262f'); fill.addColorStop(.45, '#0b0d12'); fill.addColorStop(1, '#14171e');
    x.fillStyle = fill; x.fill();
    const edge = x.createLinearGradient(14, 0, 1010, 0);
    ['#7f8898', '#ffffff', '#8a93a3', '#f2f5fa', '#7f8898'].forEach((s, i, a) => edge.addColorStop(i / (a.length - 1), s));
    x.lineWidth = 9; x.strokeStyle = edge; x.stroke();
    hubRoundRect(x, 30, 30, 964, 148, 74); x.lineWidth = 2.5; x.strokeStyle = 'rgba(226,190,120,.85)'; x.stroke();
    const text = label.toUpperCase(); let size = 76;
    do { x.font = `700 ${size}px ${HUB_FONT}`; size -= 2; } while (hubSpaced(x, text, 0, 0, 7, false) > 860 && size > 40);
    x.textBaseline = 'middle'; x.textAlign = 'left'; x.shadowColor = accent; x.shadowBlur = 24;
    const ink = x.createLinearGradient(0, 64, 0, 150); ink.addColorStop(0, '#ffffff'); ink.addColorStop(1, '#d5dbe6');
    x.fillStyle = ink; hubSpaced(x, text, 512, 108, 7);
    return hubTexture(c);
  }
  function hubCrownTexture() {
    const [c, x] = hubCanvas(512, 512);
    const bg = x.createRadialGradient(256, 256, 20, 256, 256, 256);
    bg.addColorStop(0, '#1b2334'); bg.addColorStop(.7, '#07090e'); bg.addColorStop(1, '#0b0d13');
    x.fillStyle = bg; x.beginPath(); x.arc(256, 256, 254, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(230,196,128,.9)'; x.lineWidth = 5; x.beginPath(); x.arc(256, 256, 236, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 2; x.beginPath(); x.arc(256, 256, 214, 0, Math.PI * 2); x.stroke();
    const goldInk = x.createLinearGradient(0, 170, 0, 350);
    goldInk.addColorStop(0, '#fff1c8'); goldInk.addColorStop(.5, '#e2b665'); goldInk.addColorStop(1, '#9c7232');
    x.strokeStyle = goldInk; x.lineWidth = 8; x.lineJoin = 'round'; x.shadowColor = 'rgba(255,214,140,.85)'; x.shadowBlur = 22;
    x.beginPath(); x.moveTo(138, 315); x.lineTo(99, 218); x.lineTo(165, 248);
    x.lineTo(186, 202); x.lineTo(222, 237); x.lineTo(256, 170);
    x.lineTo(290, 237); x.lineTo(326, 202); x.lineTo(347, 248);
    x.lineTo(413, 218); x.lineTo(374, 315); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(138, 315); x.lineTo(256, 277); x.lineTo(374, 315);
    x.moveTo(144, 332); x.lineTo(368, 332); x.stroke();
    return hubTexture(c);
  }
  let hubGlowMap = null;
  function hubGlowSprite(color, scale, opacity = 1) {
    if (!hubGlowMap) {
      const [c, x] = hubCanvas(128, 128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.55)');
      g.addColorStop(.45, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128); hubGlowMap = hubTexture(c);
    }
    const sprite = new T.Sprite(new T.SpriteMaterial({map: hubGlowMap, color, opacity, ...hubAdditive, toneMapped: false}));
    sprite.scale.setScalar(scale); return sprite;
  }

  function hubSky() {
    const sky = new T.Mesh(new T.SphereGeometry(330, 48, 24), hubShader(`
      uniform vec2 uDowntown;varying vec3 vWorld;
      void main(){vec3 d=normalize(vWorld-cameraPosition);float el=d.y;
        float toward=pow(max(dot(normalize(d.xz+1e-4),uDowntown),0.),2.);
        vec3 col=mix(vec3(.034,.04,.088),vec3(.010,.013,.034),smoothstep(.04,.7,el));
        col+=mix(vec3(.15,.09,.2),vec3(.5,.28,.15),toward)*exp(-max(el,0.)*8.)*(.6+.5*toward);
        vec2 cu=d.xz/(max(el,0.)+.16)*1.25+vec2(uTime*.006,0.);
        float cloud=fbm(cu)*.75+fbm(cu*2.7+4.)*.25;
        float wisp=smoothstep(.5,.8,cloud)*smoothstep(-.01,.05,el)*(1.-smoothstep(.16,.4,el));
        col=mix(col,mix(vec3(.12,.08,.16),vec3(.62,.38,.22),toward),wisp*.5);
        float neb=fbm(d.xz/(el+.5)*1.7+9.)*smoothstep(.2,.75,el);
        col+=vec3(.07,.045,.14)*neb*neb*1.6;
        col=mix(col,vec3(.018,.02,.032),smoothstep(0.,-.08,el));
        gl_FragColor=vec4(col,1.);}`,
      {uDowntown: {value: new T.Vector2(Math.sin(HUB_DOWNTOWN), Math.cos(HUB_DOWNTOWN))}},
      {material: {side: T.BackSide, depthWrite: false}}));
    sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
    return sky;
  }

  function hubStars() {
    const count = 1600, position = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const y = .03 + .97 * Math.pow(hubHash(i * 1.37), .85), az = hubHash(i * 3.11) * Math.PI * 2, r = Math.sqrt(1 - y * y) * 300;
      position.set([Math.sin(az) * r, y * 300, Math.cos(az) * r], i * 3); seed[i] = hubHash(i * 7.77) * 100;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    const starField = new T.Points(geometry, new T.ShaderMaterial({...hubAdditive, uniforms: {uTime: hubTime, uPR: hubPixelRatio},
      vertexShader: `attribute float aSeed;uniform float uTime,uPR;varying float vA;varying float vWarm;
        void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
          float s=fract(aSeed*.731),big=step(.975,s);
          float tw=.62+.38*sin(uTime*(1.2+2.6*fract(aSeed*.37))+aSeed*6.);
          vA=(.32+.68*fract(aSeed*.191))*tw*smoothstep(.02,.18,normalize(position).y);vWarm=step(.6,fract(aSeed*.53));
          gl_PointSize=uPR*(1.+1.9*s*s+big*2.6);}`,
      fragmentShader: hubOutput(`varying float vA;varying float vWarm;
        void main(){float d=length(gl_PointCoord-.5);float g=smoothstep(.5,0.,d);g*=g;
          gl_FragColor=vec4(mix(vec3(.74,.82,1.),vec3(1.,.9,.78),vWarm)*g*vA,1.);}`)}));
    starField.renderOrder = -9; starField.frustumCulled = false; scene.add(starField);
    return starField;
  }

  function hubSkyline() {
    // One merged mesh (one draw call) for ~350 Toronto towers on a 360° horizon,
    // with procedural lit windows instead of hundreds of separate boxes.
    const position = [], windows = [], m = new T.Matrix4(), v = new T.Vector3();
    const addTower = (az, dist, w, h, d, seed) => {
      const box = new T.BoxGeometry(w, h, d), p = box.getAttribute('position'), n = box.getAttribute('normal'), index = box.index;
      m.makeRotationY(az).setPosition(Math.sin(az) * dist, -1.6 + h / 2, Math.cos(az) * dist);
      for (let k = 0; k < index.count; k++) {
        const i = index.getX(k);
        v.fromBufferAttribute(p, i).applyMatrix4(m); position.push(v.x, v.y, v.z);
        const roof = Math.abs(n.getY(i)) > .5;
        windows.push(roof ? -1 : Math.abs(n.getX(i)) > .5 ? p.getZ(i) + d / 2 : p.getX(i) + w / 2, p.getY(i) + h / 2, seed);
      }
      box.dispose();
    };
    for (let i = 0; i < 240; i++) {
      const az = i / 240 * Math.PI * 2 + (hubHash(i * 3.3) - .5) * .015;
      const core = Math.exp(-Math.pow(hubWrap(az - HUB_DOWNTOWN) / .38, 2));
      if (core < .1 && hubHash(i * 9.2) > .62) continue;
      const dist = 128 + hubHash(i * 7.7) * 34 - core * 10;
      const h = 1.6 + hubHash(i * 1.9) * (3 + core * 11) + (hubHash(i * 5.1) > .9 ? core * 6 : 0);
      addTower(az, dist, 2.4 + hubHash(i * 2.7) * 3, h, 2.4 + hubHash(i * 4.4) * 2.6, hubHash(i * 11.1));
      if (core > .25 && hubHash(i * 13.7) > .45) addTower(az + .004, dist + 9 + hubHash(i * 6.1) * 9,
        2.2 + hubHash(i * 8.3) * 2.6, h * (.55 + hubHash(i * 2.2) * .7), 2.8, hubHash(i * 17.3));
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aWin', new T.Float32BufferAttribute(windows, 3));
    const city = new T.Mesh(geometry, hubShader(`varying vec3 vWin;varying vec3 vWorld;
      void main(){vec3 col=vec3(.016,.019,.03);
        if(vWin.x>=0.){vec2 cell=vec2(vWin.x/.5,vWin.y/.62),id=floor(cell),f=fract(cell);
          float lit=step(.66,hash12(id+vWin.z*91.7))*step(.7,vWin.y);
          float shape=smoothstep(.12,.2,f.x)*smoothstep(.88,.8,f.x)*smoothstep(.16,.26,f.y)*smoothstep(.84,.74,f.y);
          vec3 tint=mix(vec3(1.,.76,.44),vec3(.6,.8,1.),step(.74,hash12(id*1.7+vWin.z*13.)));
          float flick=.82+.18*sin(uTime*(.4+hash12(id)*1.6)+hash12(id*3.1)*6.28);
          col+=tint*lit*shape*.5*flick;}
        float haze=smoothstep(110.,175.,length(vWorld.xz))*.4+(1.-smoothstep(-1.6,9.,vWorld.y))*.3;
        col=mix(col,vec3(.11,.075,.12),clamp(haze,0.,.75));
        gl_FragColor=vec4(col,1.);}`, {}, {vertexShader:
      'attribute vec3 aWin;varying vec3 vWin;varying vec3 vWorld;void main(){vWin=aWin;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}'}));
    city.frustumCulled = false; scene.add(city);
    // CN Tower: a lathe silhouette with an animated LED pod and a blinking beacon.
    const tower = new T.Mesh(new T.LatheGeometry([[2.7,0],[2.1,3],[1.35,12],[1.02,24],[.95,28.2],[2.55,28.6],[2.85,29.6],[2.6,30.9],
      [1.15,31.4],[.72,33.5],[.64,35.6],[1.08,36.1],[1.08,37],[.52,37.4],[.24,38.2],[.15,46.5]].map(([r, y]) => new T.Vector2(r, y)), 28),
      hubShader(`varying vec3 vWorld;
        void main(){float y=(vWorld.y+1.6)/.62;vec3 col=vec3(.03,.034,.05);
          float pod=smoothstep(28.5,28.8,y)*(1.-smoothstep(30.8,31.1,y));
          col+=mix(vec3(.62,.36,1.),vec3(1.,.78,.42),.5+.5*sin(uTime*.35))*pod*(.55+.45*sin(y*7.-uTime*1.4))*.9;
          col+=vec3(1.,.86,.62)*smoothstep(36.,36.2,y)*(1.-smoothstep(36.9,37.1,y))*.7;
          col+=vec3(.55,.42,.9)*(1.-abs(fract(y*.14)-.5)*2.)*.035*step(y,28.);
          gl_FragColor=vec4(mix(col,vec3(.11,.075,.12),.3*(1.-smoothstep(0.,30.,y))),1.);}`));
    tower.scale.setScalar(.62); tower.position.set(Math.sin(HUB_DOWNTOWN) * 140, -1.6, Math.cos(HUB_DOWNTOWN) * 140); scene.add(tower);
    const beacon = hubGlowSprite('#ff3b3b', 2.4, .9); beacon.position.set(tower.position.x, 46.5 * .62 - 1.4, tower.position.z); scene.add(beacon);
    const podGlow = hubGlowSprite('#c9a2ff', 11, .3); podGlow.position.set(tower.position.x, 29.6 * .62 - 1.6, tower.position.z); scene.add(podGlow);
    animated.push(t => { beacon.material.opacity = reduced ? .8 : .25 + .75 * Math.pow(Math.max(0, Math.sin(t * 2.4)), 6); });
    // Rogers Centre dome beside the tower.
    const dome = new T.Mesh(new T.SphereGeometry(7.5, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), hubShader(`varying vec3 vWorld;varying vec3 vN;
      void main(){vec3 col=vec3(.035,.04,.058)+vec3(.9,.92,1.)*pow(1.-abs(vN.z),3.)*.05;
        col+=vec3(.95,.82,.62)*smoothstep(.05,0.,abs(vWorld.y+1.35))*.6;gl_FragColor=vec4(mix(col,vec3(.11,.075,.12),.35),1.);}`));
    dome.scale.set(.75, .32, .75); dome.position.set(Math.sin(HUB_DOWNTOWN + .07) * 134, -1.6, Math.cos(HUB_DOWNTOWN + .07) * 134); scene.add(dome);
    return [city, tower, beacon, podGlow, dome];
  }

  function hubWater() {
    // Lake Ontario. Procedural mode: shimmering columns of skyline light and the CN
    // Tower's reflection. Photo mode (uPhoto=1): a calm, rotation-independent shimmer
    // whose far water turns transparent, so the skyline photo's own lake shows at the
    // horizon and the 3D lake and the photo meet without a seam.
    const material = hubShader(`uniform vec2 uDowntown;uniform float uTowerAz,uPhoto;varying vec3 vWorld;
      void main(){vec3 toP=vWorld-cameraPosition;float dist=length(toP.xz);
        float toward=pow(max(dot(normalize(vWorld.xz+1e-4),uDowntown),0.),3.)*(1.-uPhoto);
        vec3 col=mix(vec3(.008,.013,.026),vec3(.09,.065,.1),smoothstep(25.,300.,dist));
        col+=vec3(.42,.24,.13)*toward*smoothstep(50.,320.,dist)*.35;
        float azc=atan(toP.x,toP.z);float cell=floor(azc*240.);
        float lit=step(mix(.82,.42,toward),hash12(vec2(cell,3.7)))*(1.-uPhoto);
        float rip=vnoise(vec2(vWorld.x*1.1+vWorld.z*.3,dist*1.6-uTime*1.3))*vnoise(vec2(azc*900.,dist*.35+uTime*.4));
        vec3 tint=mix(vec3(1.,.7,.4),vec3(.62,.8,1.),step(.8,hash12(vec2(cell,9.1))));
        col+=tint*lit*smoothstep(.22,.55,rip)*smoothstep(16.,70.,dist)*.38;
        float ad=abs(atan(sin(azc-uTowerAz),cos(azc-uTowerAz)));
        col+=vec3(.75,.55,1.)*exp(-ad*ad*9000.)*smoothstep(.3,.7,rip+.3)*smoothstep(30.,110.,dist)*.5*(1.-uPhoto);
        float calm=vnoise(vec2(dist*.9-uTime*.5,vWorld.y))*vnoise(vec2(length(vWorld.xz)*2.1+uTime*.3,3.));
        col+=vec3(.55,.42,.5)*smoothstep(.3,.6,calm)*smoothstep(16.,60.,dist)*.14*uPhoto;
        float alpha=1.-uPhoto*smoothstep(38.,150.,dist);
        gl_FragColor=vec4(col,alpha);}`,
      {uDowntown: {value: new T.Vector2(Math.sin(HUB_DOWNTOWN), Math.cos(HUB_DOWNTOWN))}, uTowerAz: {value: HUB_DOWNTOWN}, uPhoto: {value: 0}},
      {material: {transparent: true, depthWrite: false}});
    const water = new T.Mesh(new T.CircleGeometry(420, 96), material);
    water.rotation.x = -Math.PI / 2; water.position.y = -1.6; water.renderOrder = -5; scene.add(water);
    return material;
  }

  // Backdrop with the locked homepage's look (hub-art/cosmic-skyline.webp): moon,
  // spiral galaxy and starfield over the night Toronto skyline and lake. It is
  // scene.background, stays put while the ring turns (a carousel in front of the
  // city) and is re-pinned to the horizon every frame, so its waterline meets the
  // 3D lake during the fly-in and when the viewer looks up or down. Falls back to
  // the procedural city if it is missing or fails to decode.
  const HUB_SKYLINE = {waterline: .777, above: 23.2, centre: .525}; // waterline row (from top), degrees of sky above it, framing (moon, CN Tower, galaxy)
  let hubBackdrop = null;
  function hubPhotoBackdrop(procedural, water) {
    const src = window.STAAR_HUB_SKYLINE;
    const fallback = () => { hubBackdrop = null; scene.background = new T.Color('#020611'); procedural.forEach(o => { o.visible = true; }); water.uniforms.uPhoto.value = 0; if (hubLoopReady) requestDraw(); };
    if (typeof src !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(src)) return false;
    procedural.forEach(o => { o.visible = false; });
    scene.background = new T.Color('#140f1f'); // dusk tone for the instant before the photo decodes
    water.uniforms.uPhoto.value = 1;
    hubBackdrop = {ready: false, texture: null};
    hubBackdrop.texture = new T.TextureLoader().load(src, texture => {
      if (disposed || !hubBackdrop) { texture.dispose(); return; }
      texture.colorSpace = T.SRGBColorSpace;
      texture.wrapS = T.MirroredRepeatWrapping; texture.wrapT = T.ClampToEdgeWrapping; // wide screens mirror, never smear
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      scene.background = texture; hubBackdrop.ready = true;
      hubAlignBackdrop(); if (hubLoopReady) requestDraw();
    }, undefined, fallback);
    return true;
  }
  const hubProbe = new T.Vector3(), hubAhead = new T.Vector3();
  function hubAlignBackdrop() {
    if (!hubBackdrop?.ready) return;
    const texture = hubBackdrop.texture, image = texture.image;
    if (!image?.width) return;
    camera.updateMatrixWorld();
    camera.getWorldDirection(hubAhead); hubAhead.y = 0;
    if (hubAhead.lengthSq() < 1e-6) hubAhead.set(0, 0, -1);
    hubAhead.normalize();
    const screenY = lift => {
      hubProbe.copy(camera.position).addScaledVector(hubAhead, 1000); hubProbe.y += lift;
      return (hubProbe.project(camera).y + 1) / 2;
    };
    const horizon = screenY(0), top = screenY(1000 * Math.tan(T.MathUtils.degToRad(HUB_SKYLINE.above)));
    const kv = HUB_SKYLINE.waterline / Math.max(.02, top - horizon);
    const ku = kv * (camera.aspect || 1) / (image.width / image.height);
    texture.repeat.set(ku, kv);
    texture.offset.set(HUB_SKYLINE.centre - ku / 2, (1 - HUB_SKYLINE.waterline) - horizon * kv);
  }

  function hubPlatform() {
    // Obsidian floor: concentric gold rings round the pedestal and a soft light pool
    // under each portal that brightens with focus. No radial lines.
    const portalPos = Array.from({length: ids.length}, () => new T.Vector3());
    const portalCol = ids.map(id => new T.Color((HUB_ACCENTS[id] || ['#bfe6ff'])[0]));
    const floorMesh = new T.Mesh(new T.CircleGeometry(13.6, 160), hubShader(`uniform vec3 uPortal[10];uniform vec3 uPortalCol[10];uniform float uRing;varying vec3 vWorld;
      float ringLine(float x,float w){float fw=fwidth(x);return 1.-smoothstep(w-fw,w+fw,abs(x));}
      void main(){vec2 p=vWorld.xz;float r=length(p);
        vec3 col=mix(vec3(.034,.038,.052),vec3(.012,.013,.019),smoothstep(0.,13.,r));
        col+=(vnoise(p*1.6)-.5)*.014+(vnoise(p*7.)-.5)*.006;
        col+=vec3(.38,.62,.9)*exp(-r*r*.16)*.2;
        vec3 gold=vec3(.86,.67,.37), chrome=vec3(.56,.65,.78);
        float a=atan(p.y,p.x);
        float glint=pow(max(0.,cos(a*4.+uTime*.31)),12.);
        col+=chrome*(ringLine(r-2.61,.03)+ringLine(r-3.94,.016)+ringLine(r-6.02,.016))*(.48+.86*glint);
        col+=gold*(ringLine(r-2.75,.026)+ringLine(r-4.35,.014)+ringLine(r-6.15,.012))*(.64+.32*glint);
        col+=gold*ringLine(r-(uRing+1.85),.03)*.55;
        // Specular-looking reflected light, not a static image laid on the floor.
        col+=chrome*exp(-abs(p.x)*2.4)*exp(-abs(p.y)*.26)*(.08+.035*sin(p.y*25.));
        for(int i=0;i<10;i++){vec2 pp=uPortal[i].xy;float w=uPortal[i].z;
          float dp=length(p-pp);col+=uPortalCol[i]*exp(-dp*dp*.3)*(.06+.5*w);}
        col*=1.-smoothstep(13.2,13.6,r)*.5;
        gl_FragColor=vec4(col,1.);}`, {uPortal: {value: portalPos}, uPortalCol: {value: portalCol}, uRing: {value: HUB_RING}}));
    floorMesh.rotation.x = -Math.PI / 2; scene.add(floorMesh);
    const side = new T.Mesh(new T.CylinderGeometry(13.6, 13.1, .9, 120, 1, true), hubChrome); side.position.y = -.45; scene.add(side);
    const lip = new T.Mesh(new T.TorusGeometry(13.6, .06, 10, 160), hubGold); lip.rotation.x = Math.PI / 2; lip.position.y = .01; scene.add(lip);
    const rim = new T.Mesh(new T.TorusGeometry(13.35, .022, 8, 160), new T.MeshBasicMaterial({color: '#9fd4ff', toneMapped: false}));
    rim.rotation.x = Math.PI / 2; rim.position.y = .02; scene.add(rim);
    return {portalPos};
  }

  function hubEnergyRing(radius, y, color, tube, glowTube, dashes, speed) {
    // Thin bright core plus a soft additive tube with light dashes travelling round.
    const group = new T.Group(); group.position.y = y; scene.add(group);
    const core = new T.Mesh(new T.TorusGeometry(radius, tube, 8, 220), new T.MeshBasicMaterial({color, toneMapped: false, transparent: true}));
    const glowMat = hubShader(`uniform vec3 uColor;uniform float uDash,uSpeed,uGain;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
      void main(){float soft=pow(abs(dot(normalize(vN),normalize(vV))),2.4);
        float dash=pow(.5+.5*sin((vUv.x*uDash-uTime*uSpeed)*6.2832),8.);
        gl_FragColor=vec4(uColor*soft*(.28+1.1*dash)*uGain,1.);}`,
      {uColor: {value: new T.Color(color)}, uDash: {value: dashes}, uSpeed: {value: speed}, uGain: {value: reduced ? 1 : 0}}, {material: hubAdditive});
    const glow = new T.Mesh(new T.TorusGeometry(radius, glowTube, 10, 220), glowMat);
    for (const ringMesh of [core, glow]) { ringMesh.rotation.x = Math.PI / 2; group.add(ringMesh); }
    core.material.opacity = reduced ? 1 : 0;
    return {group, core, glowMat};
  }

  function hubMotes(count, radius, height, color, options = {}) {
    // GPU-animated motes: positions come from time + seed, so no per-frame CPU work.
    const position = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) seed[i] = hubHash(i * 4.13 + radius) * 100;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    const points = new T.Points(geometry, new T.ShaderMaterial({...hubAdditive, uniforms: {uTime: hubTime, uScale: hubPointScale,
      uColor: {value: new T.Color(color)}, uRadius: {value: radius}, uHeight: {value: height}, uRise: {value: options.rise ?? 1},
      uSize: {value: options.size ?? 1}, uPower: {value: 1}},
      vertexShader: `attribute float aSeed;uniform float uTime,uScale,uRadius,uHeight,uRise,uSize,uPower;varying float vA;
        void main(){float s1=fract(aSeed*.917),s2=fract(aSeed*.371),s3=fract(aSeed*.613);
          float h=mod(s1*uHeight+uTime*(.25+.5*s2)*uRise,uHeight);
          float a=s3*6.2832+uTime*(.12+.2*s1)*(s2>.5?1.:-1.);
          float r=uRadius*(.25+.75*sqrt(s2));
          vec4 mv=modelViewMatrix*vec4(cos(a)*r,h,sin(a)*r,1.);gl_Position=projectionMatrix*mv;
          vA=smoothstep(0.,.12,h/uHeight)*(1.-smoothstep(.6,1.,h/uHeight))*(.4+.6*s1)*uPower;
          gl_PointSize=clamp((.035+.05*s3)*uSize*uScale/-mv.z,1.,18.);}`,
      fragmentShader: hubOutput(`uniform vec3 uColor;varying float vA;
        void main(){float d=length(gl_PointCoord-.5);float g=smoothstep(.5,0.,d);gl_FragColor=vec4(uColor*g*g*vA*1.6,1.);}`)}));
    points.frustumCulled = false; return points;
  }

  function hubStageBuild() {
    // Match the locked landing reference: round mirror-chrome bands, a
    // low black stage, champagne trim, and the luminous crown on its floor.
    // The mount keeps the character at HUB_STAGE_TOP without affecting input.
    const stage = new T.Group(); scene.add(stage);
    const mount = new T.Group(); stage.add(mount);
    const enamel = new T.MeshPhysicalMaterial({color:'#0d111a',metalness:.86,roughness:.19,
      envMapIntensity:1.3,clearcoat:1,clearcoatRoughness:.06});
    const seamGold = new T.MeshBasicMaterial({color:'#ffe1a5',toneMapped:false});
    const seamWhite = new T.MeshBasicMaterial({color:'#e4efff',toneMapped:false});
    const cylinderBand=(radius,height,y,material)=>{
      const ring=new T.Mesh(new T.CylinderGeometry(radius,radius,height,104),material);
      ring.position.y=y;stage.add(ring);
    };
    const ringStrip=(radius,y,thickness,material)=>{
      const ring=new T.Mesh(new T.TorusGeometry(radius,thickness,8,112),material);
      ring.rotation.x=Math.PI/2;ring.position.y=y;stage.add(ring);
    };
    cylinderBand(2.22,.10,.05,hubChrome);
    cylinderBand(2.12,.44,.32,enamel);
    cylinderBand(2.15,.08,.23,hubChrome);
    cylinderBand(2.16,.08,.51,hubChrome);
    cylinderBand(2.15,.05,HUB_STAGE_TOP-.025,enamel);
    ringStrip(2.24,.065,.022,seamWhite);
    ringStrip(2.16,HUB_STAGE_TOP,.019,hubGoldTrim);
    ringStrip(2.05,HUB_STAGE_TOP+.008,.013,seamGold);
    ringStrip(1.77,HUB_STAGE_TOP+.007,.011,hubChrome);
    ringStrip(1.47,HUB_STAGE_TOP+.008,.014,seamWhite);
    const crown = new T.Mesh(new T.CircleGeometry(1.22, 72), new T.MeshBasicMaterial({map: hubCrownTexture(), toneMapped: false}));
    crown.rotation.x = -Math.PI / 2; crown.position.y = HUB_STAGE_TOP + .003; mount.add(crown);
    const beamMat = hubShader(`uniform vec3 uColor;uniform float uPower;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
      void main(){float core=pow(abs(dot(normalize(vN),normalize(vV))),3.);
        float fade=exp(-vUv.y*5.5);float bands=.65+.35*sin(vUv.y*46.-uTime*3.2);
        gl_FragColor=vec4(uColor*core*fade*bands*uPower,1.);}`,
      {uColor: {value: new T.Color('#9fdcff')}, uPower: {value: reduced ? .85 : 0}}, {material: {...hubAdditive, side: T.DoubleSide}});
    const beam = new T.Mesh(new T.CylinderGeometry(.14, .48, 15, 40, 1, true), beamMat);
    beam.position.y = HUB_STAGE_TOP + 7.5; stage.add(beam);
    const motes = hubMotes(150, 1.35, 6, '#cfeeff'); motes.position.y = HUB_STAGE_TOP; stage.add(motes);
    const light = new T.PointLight('#bfe4ff', reduced ? 26 : 0, 0, 2); light.position.set(0, 2.8, 0); stage.add(light);
    // Invisible pick volume for the pedestal itself. B255: it used to be a 3.9-high column that also stood in for
    // the Guardian, so it swallowed taps on the visible part of the card behind him (and on the empty column above
    // the pedestal when no Guardian is mounted). Taps on the Guardian now test his real meshes (pick()).
    const proxy = new T.Mesh(new T.CylinderGeometry(2.25, 2.25, HUB_STAGE_TOP + .05, 24), new T.MeshBasicMaterial({visible: false}));
    proxy.position.y = (HUB_STAGE_TOP + .05) / 2; mount.add(proxy);
    hubStage = {stage, mount, beam, beamMat, motes, light, proxy};
  }

  // Continuous arrival: the Guardian flies in over the focused portal, lands on the
  // pedestal as the intro settles (the existing Build 230 flight pose, blended back
  // to standing), gives at the knees, and hands over to breathing. Under Reduce
  // Motion he simply stands there from the start.
  // Flight pose joints (arms swept, legs trailing) and landing knees, built in the flight group's facing frame
  // so the pose is independent of bone roll. Shared by the hub and the rooms.
  function guardianFlightRig(flight, guardian) {
    flight.updateMatrixWorld(true);
    const frameInverse = flight.getWorldQuaternion(new T.Quaternion()).invert(), q = new T.Quaternion();
    const rig = (name, extra) => {
      const joint = guardian.getObjectByName('B230_QA_Joint_' + name);
      if (!joint?.isBone) return [];
      const inverse = frameInverse.clone().multiply(joint.getWorldQuaternion(q)).invert();
      return [{joint, rest: joint.quaternion.clone(), ...extra,
        pitchAxis: new T.Vector3(1, 0, 0).applyQuaternion(inverse), spreadAxis: new T.Vector3(0, 0, 1).applyQuaternion(inverse)}];
    };
    const flightJoints = [
      ['Chest', .12, 0, 0],
      ['UpperArm_L', -1.28, -.28, -.22], ['UpperArm_R', -.72, .55, .30],
      ['Forearm_L', -.20, 0, -.10], ['Forearm_R', -.42, 0, .16],
      ['Hand_L', .12, -.03, -.06], ['Hand_R', .18, .06, .10],
      ['Thigh_L', .20, 0, 0], ['Thigh_R', .29, 0, 0],
      ['Calf_L', -.23, 0, 0], ['Calf_R', -.31, 0, 0],
    ].flatMap(([name, pitch, spread, steer]) => rig(name, {pitch, spread, steer}));
    const knees = [['Thigh_L', .22], ['Thigh_R', .22], ['Calf_L', -.36], ['Calf_R', -.36]].flatMap(([name, bend]) => rig(name, {bend}));
    return {flightJoints, knees, q};
  }
  const HUB_GUARDIAN_FLIGHT = {start: 2.0, seconds: 2.3, settle: .6};
  // B277 where he dives: just short of the portal card's centre, in the stage mount's frame
  function hubDiveTarget(portal) {
    const w = new T.Vector3(); portal.lifted.getWorldPosition(w); w.y += portal.mid * 1.1;
    return hubStage.mount.worldToLocal(w).multiplyScalar(.94);
  }
  function hubGuardianArrival() {
    const {flight, guardian, wingPose} = hubGuardianFlight;
    const occupy = () => {
      // The stage light would sit inside his chest: make it a frontal key light (the
      // mount turns with the camera, so it stays frontal) and let the beam step back
      // as soon as he appears, so he never flies through a blown-out beam.
      flight.visible = true;
      hubStage.guardian = guardian;
      hubStage.mount.add(hubStage.light); hubStage.light.position.set(0, 3.4, 3.4);
    };
    const land = () => {
      hubGuardianFlight.active = false;
      flight.position.set(0, 0, 0); flight.rotation.set(0, 0, 0);
      wingPose?.(true,1); occupy();
      guardianArrivalPending = true;
      if (hubLoopReady) requestDraw();
    };
    if (reduced) { land(); return; }
    flight.visible = false;
    if (!wingPose) { // B277: the wingless Guardian flies the Marvel-style power flight (option C)
      const pf = createPowerFlight({flight, guardian, parent: hubStage.mount, camera, groundY: HUB_STAGE_TOP, reduced, relax: guardianArmRelax});
      const arrival = pf.arrive(guardianArrivalSpline(false));
      let begin = null;
      hubPowerFlight = {pf, occupy, land};
      if (window.STAAR_FLIGHT_QA === true) { // render/QA only: scrub any frame; never set in the shipped scene
        window.__staarFlight = {
          duration: {arrive: arrival.duration},
          diveTarget: i => hubDiveTarget(hubPortals[i]).toArray(),
          portals: () => clickable.filter(n => String(n.userData?.action || '').startsWith('world:')).map(n => ({action: n.userData.action, local: hubStage.mount.worldToLocal(n.getWorldPosition(new T.Vector3())).toArray()})),
          scrub(kind, t, target) {
            hubGuardianFlight.active = false; occupy();
            const seq = kind === 'arrive' ? arrival : pf.depart(new T.Vector3(...target));
            hubRig.setChase(null); hubRig.update(0); camera.updateMatrixWorld(true);
            if (kind === 'dive') { // the hub camera's own chase, as a tap on a portal plays it
              const side = diveChaseSide(seq, hubStage.mount.worldToLocal(camera.getWorldPosition(new T.Vector3())));
              hubRig.setChase(diveChase(seq, t, side));
            }
            if (t < seq.duration) pf.play(seq, t); else { pf.play(seq, seq.duration - 1e-3); flight.visible = false; }
            requestDraw();
            const cw = hubStage.mount.localToWorld(seq.sampleCenter(Math.min(t, seq.duration)).clone());
            if (window.STAAR_FLIGHT_VIEW && kind !== 'dive') { const o = window.STAAR_FLIGHT_VIEW; window.STAAR_FLIGHT_CAM = {pos: [cw.x + o[0], cw.y + o[1], cw.z + o[2]], look: [cw.x, cw.y, cw.z]}; } else window.STAAR_FLIGHT_CAM = null;
            hubRig.update(0); camera.updateMatrixWorld(true);
            const c = cw.clone().project(camera);
            return {duration: seq.duration, ndc: [c.x, c.y]};
          },
        };
      }
      animated.push(time => {
        if (!hubGuardianFlight.active || disposed) return;
        begin ??= Math.max(time, HUB_GUARDIAN_FLIGHT.start);
        if (time < begin) return;
        if (!flight.visible) occupy();
        const t = time - begin;
        if (t < arrival.duration) { pf.play(arrival, t); return; }
        pf.rest(); land();
      });
      return;
    }
    const {flightJoints, knees, q} = guardianFlightRig(flight, guardian);
    const path = guardianArrivalSpline(false);
    let begin = null;
    animated.push(time => {
      if (!hubGuardianFlight.active || disposed) return;
      begin ??= Math.max(time, HUB_GUARDIAN_FLIGHT.start);
      if (time < begin) return; // the pedestal waits empty while the hub powers up
      if (!flight.visible) occupy();
      const progress = Math.min((time - begin) / HUB_GUARDIAN_FLIGHT.seconds, 1);
      if (progress < 1) {
        wingPose?.(false,progress);
        path.getPointAt(guardianFlightDistance(progress),flight.position);
        const bank = Math.sin(Math.PI * progress) * (1 - progress);
        flight.rotation.set(.16 * bank, -.32 * bank, .38 * bank);
        const poseWeight = 1 - T.MathUtils.smoothstep(progress, .66, 1), steering = Math.sin(progress * Math.PI * 2);
        for (const {joint, rest, pitch, spread, steer, pitchAxis, spreadAxis} of flightJoints) {
          joint.quaternion.copy(rest)
            .multiply(q.setFromAxisAngle(pitchAxis, pitch * poseWeight))
            .multiply(q.setFromAxisAngle(spreadAxis, (spread + steer * steering) * poseWeight));
        }
        return;
      }
      // Touchdown: the knees give and straighten again while the body dips and rises.
      flight.position.set(0, 0, 0); flight.rotation.set(0, 0, 0);
      for (const {joint, rest} of flightJoints) joint.quaternion.copy(rest);
      const u = Math.min((time - begin - HUB_GUARDIAN_FLIGHT.seconds) / HUB_GUARDIAN_FLIGHT.settle, 1);
      if (u < 1) wingPose?.(true,u);
      const give = Math.sin(Math.PI * u) * (1 - .35 * u);
      flight.position.y = -.055 * give;
      for (const {joint, rest, bend, pitchAxis} of knees) joint.quaternion.copy(rest).multiply(q.setFromAxisAngle(pitchAxis, bend * give));
      if (u >= 1) land();
    });
  }


  // ─────────────────────────── B255: the Guardian in every locked room ───────────────────────────
  // His spot comes from the room's own geometry (the preview build now, an approved world GLB later): a tagged
  // stage or the open floor near the front of the scene, clear of furniture for his whole height, in view of the
  // camera. He never stands inside an object and never floats.
  function roomGuardianSpot(footprint, height = 3.7) {
    // B256: with a mounted world and walking on, the camera follows the walker closely. He is placed for the room's
    // own overview view (captured before the walk camera took over), the same frame he arrives in everywhere else.
    const view = roomOverview?.camera ?? camera, aim = roomOverview?.target ?? controls.target;
    scene.updateMatrixWorld(true); view.updateMatrixWorld(true);
    const surfaces = [], solids = [], thin = [];
    scene.traverseVisible(node => {
      if (!node.isMesh || node.userData.staarGuardianPart || node.userData.staarBackdrop || node.userData.staarArchitecturalGlazing || node.userData.staarLightingOnly) return; // sky, lake and far shore are not the room
      const b = new T.Box3().setFromObject(node);
      if (b.isEmpty() || !Number.isFinite(b.min.x + b.max.x + b.min.z + b.max.z)) return;
      if (b.max.x < -18 || b.min.x > 18 || b.max.z < -18 || b.min.z > 18) return; // skyline and backdrop
      surfaces.push(node);
      // curves (light lines, rings, bridges) have huge boxes but almost no body: test those with rays instead
      if (node.geometry?.type === 'TubeGeometry' || node.geometry?.type === 'TorusGeometry') thin.push(node); else solids.push(b);
    });
    const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0), from = new T.Vector3(), n = new T.Vector3(), ndc = new T.Vector3(), ndcFeet = new T.Vector3(), ndcHead = new T.Vector3();
    const stageOf = o => { for (let x = o; x; x = x.parent) if (x.userData?.staarGuardianStage) return x; return null; };
    // B256: the room's floor level is measured: the most common height of the lowest flat surface on a grid around the
    // view. 0 in the preview rooms; wherever the visible floor of a mounted world file actually is (a Build 201/214
    // world's visible floor can sit tens of centimetres above the lowest point of the file).
    const floorLevel = (() => {
      const bins = new Map(), t = aim;
      for (let x = t.x - 6; x <= t.x + 6.001; x += 1) for (let z = t.z - 5; z <= t.z + 5.001; z += 1) {
        from.set(x, 40, z); ray.set(from, down); ray.far = 60;
        let lowest = null;
        for (const hit of ray.intersectObjects(surfaces, false)) {
          if (!hit.face || Math.abs(n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y) < .85) continue;
          lowest = hit.point.y;
        }
        if (lowest === null) continue;
        const key = Math.round(lowest / .05), bin = bins.get(key) ?? {count: 0, sum: 0};
        bin.count++; bin.sum += lowest; bins.set(key, bin);
      }
      let best = null;
      for (const bin of bins.values()) if (!best || bin.count > best.count) best = bin;
      return best ? best.sum / best.count : 0;
    })();
    const workCollision = workLandingNavigation && createTriangleCollisionIndex(workLandingNavigation.triangles,{
      feet:workLandingNavigation.groundOptions.feet,height,
    });
    if(workLandingNavigation && !workCollision?.ok)return null;
    const support = (x, z) => {
      if(workLandingNavigation){
        const ground=workLandingNavigation.groundIndex.supportAt({x,z},{
          ...workLandingNavigation.groundOptions,radius:footprint*.45,
        });
        return ground.supported ? {y:ground.height,stage:null} : null;
      }
      from.set(x, 40, z); ray.set(from, down); ray.far = 60;
      const flat = [];
      for (const hit of ray.intersectObjects(surfaces, false)) {
        if (hit.point.y >= floorLevel + 4.2) continue;          // overhead rings, arches, signs
        if (!hit.face) return null;
        n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        if (Math.abs(n.y) < .85) { if (!flat.length) return null; break; } // the first thing below is not a floor
        flat.push(hit);
      }
      if (!flat.length) return null;
      const top = flat[0], stage = stageOf(top.object), floorY = flat.at(-1).point.y;
      if (stage) return {y: top.point.y, stage};
      // the room's floor (rugs and floor rings count), never a raised island, table or ledge
      return top.point.y - floorY < .1 && Math.abs(top.point.y - floorLevel) < .3 ? {y: top.point.y, stage: null} : null;
    };
    const clearAt = (x, y, z) => {
      if(workCollision){
        for(const radius of [1.6,1,.6,.45].map(factor=>footprint*factor)){
          if(!workCollision.collides({x,z},radius))return radius;
        }
        return 0;
      }
      let clear = 9;
      for (const b of solids) {
        if (b.max.y <= y + .25 || b.min.y >= y + height) continue;
        const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
        clear = Math.min(clear, Math.hypot(dx, dz));
      }
      return clear;
    };
    const target = aim, pref = {x: target.x, z: target.z + 1.2};
    const candidates = [];
    const reach = world === 'work' ? {x: 9, front: 9} : {x: 6, front: 5};
    for (let x = target.x - reach.x; x <= target.x + reach.x + .001; x += .5) for (let z = target.z - 5; z <= target.z + reach.front + .001; z += .5) {
      const ground = support(x, z); if (!ground) continue;
      ndc.set(x, ground.y + height * .5, z).project(view);
      if (Math.abs(ndc.x) > .62 || Math.abs(ndc.y) > .7 || ndc.z > 1) continue;
      // B256: his whole figure fits the frame at a readable size. A close camera (the walking view of a mounted world
      // sits 6 m behind the walker) must never be filled by him, and he never stands on the walker's start.
      const feetNdc = ndcFeet.set(x, ground.y, z).project(view).y, headNdc = ndcHead.set(x, ground.y + height, z).project(view).y;
      if (headNdc > .95 || feetNdc < -.95 || headNdc - feetNdc > 1.1) continue;
      if (walkController && Math.hypot(x - controls.target.x, z - controls.target.z) < 1.4) continue;
      let clear = clearAt(x, ground.y, z);
      if (ground.stage) {
        const sb = new T.Box3().setFromObject(ground.stage), c = sb.getCenter(new T.Vector3());
        clear = Math.min(clear, (sb.max.x - sb.min.x) / 2 - Math.hypot(x - c.x, z - c.z));
      }
      if (clear < footprint * .6) continue;
      const score = Math.min(clear, footprint * 1.6) - .3 * Math.hypot(x - pref.x, z - pref.z) + (ground.stage ? .8 : 0) - 1.2 * Math.abs(ndc.x);
      candidates.push({x, y: ground.y, z, clearance: clear, support: ground.stage ? 'stage' : 'floor', score});
    }
    if (!candidates.length) return null;
    // Seen whole from the camera: nothing in front of his feet, legs, body, head or wing tips; and he must not stand
    // in front of a labelled control (the room's tappable panels stay visible and tappable).
    const sight = new T.Raycaster(), eye = view.position, to = new T.Vector3(), dir = new T.Vector3();
    const thinBlocked = c => {
      for (const h of [1, 2, 3]) for (let k = 0; k < 16; k++) {
        sight.set(to.set(c.x, c.y + h * height / 3.7, c.z), dir.set(Math.sin(k * Math.PI / 8), 0, Math.cos(k * Math.PI / 8))); sight.far = footprint * .6;
        if (sight.intersectObjects(thin, false).length) return true;
      }
      return false;
    };
    const hidden = c => {
      const side = new T.Vector3(eye.z - c.z, 0, c.x - eye.x).normalize().multiplyScalar(footprint * .75);
      // feet and shins count once each; body, head and wing tips must all be in sight
      let n = 0;
      // sample heights are fractions of his height (identical to B255 at the heroic 3.7)
      for (const [ox, oy, oz, w] of [[0, height * .15 / 3.7, 0, 1], [0, height / 3.7, 0, 1], [0, height * 1.9 / 3.7, 0, 9], [0, height * 2.8 / 3.7, 0, 9], [0, height * .93, 0, 9], [side.x, height * .7, side.z, 9], [-side.x, height * .7, -side.z, 9]]) {
        to.set(c.x + ox, c.y + oy, c.z + oz); dir.subVectors(to, eye); const far = dir.length(); sight.set(eye, dir.normalize()); sight.far = far - .05;
        if (sight.intersectObjects(surfaces, false).length) n += w;
      }
      return n;
    };
    const controlBox = new T.Box3(), controlCentre = new T.Vector3();
    const covers = c => {
      let n = 0;
      for (const node of clickable) {
        if (node.userData.barOnly) continue; // a control-bar button, not in the room
        // B257: the centre and the four edges of the control (80 % of its half-size), so no part of a label is hidden
        const cb = controlBox.setFromObject(node), cc = cb.getCenter(controlCentre), hx = (cb.max.x - cb.min.x) * .4, hy = (cb.max.y - cb.min.y) * .4;
        let covered = false;
        for (const [ox, oy] of [[0, 0], [-hx, 0], [hx, 0], [0, -hy], [0, hy]]) {
          dir.set(cc.x + ox - eye.x, cc.y + oy - eye.y, cc.z - eye.z);
          for (let k = 1; k < 24 && !covered; k++) {
            const px = eye.x + dir.x * k / 24, py = eye.y + dir.y * k / 24, pz = eye.z + dir.z * k / 24;
            // body below the wings, full wing span above 45 % of his height
            covered = Math.hypot(px - c.x, pz - c.z) < footprint * (py > c.y + height * .45 ? 1 : .45) && py > c.y && py < c.y + height;
          }
          if (covered) break;
        }
        if (covered) n++;
      }
      return n;
    };
    candidates.sort((a, b) => b.score - a.score);
    const seen = [];
    for (const c of candidates) {
      if (seen.length >= 12 || c.score < candidates[0].score - 5) break;
      if (thinBlocked(c)) continue;
      c.hiddenPoints = hidden(c); if (c.hiddenPoints > 2) continue;        // only feet / shins may be behind something low
      c.coveredControls = covers(c); if (c.coveredControls) continue;
      c.score -= .6 * c.hiddenPoints; seen.push(c);
    }
    if (seen.length) { candidates.length = 0; candidates.push(...seen); }
    else for (const c of candidates.slice(0, 20)) { c.hiddenPoints ??= hidden(c); c.coveredControls ??= covers(c); c.score -= .2 * c.hiddenPoints + 1.5 * c.coveredControls; }
    // How far he can walk from a spot along 16 headings: same surface level, body clear of every object.
    const freeRun = c => {
      const runs = [];
      for (let k = 0; k < 16; k++) {
        const th = k * Math.PI / 8; let d = 0;
        for (let step = .25; step <= 8.001; step += .25) {
          const x = c.x + Math.sin(th) * step, z = c.z + Math.cos(th) * step, g = support(x, z);
          if (!g || Math.abs(g.y - c.y) > .06 || clearAt(x, g.y, z) < footprint * .45) break;
          // he stays in the camera's view while he walks
          ndc.set(x, g.y + height * .5, z).project(view); if (Math.abs(ndc.x) > .7 || Math.abs(ndc.y) > .8 || ndc.z > 1) break;
          d = step;
        }
        runs.push(d);
      }
      return runs;
    };
    // the ten best standing spots are re-ranked by how much room he has to walk from them
    candidates.sort((a, b) => b.score - a.score);
    let best = null;
    for (const c of candidates.slice(0, 10)) {
      c.freeRun = freeRun(c);
      c.walkScore = c.score + .35 * Math.min(Math.max(...c.freeRun), 6);
      if (!best || c.walkScore > best.walkScore) best = c;
    }
    const toCamera = Math.atan2(view.position.x - best.x, view.position.z - best.z);
    best.viewPosition = view.position.clone();
    best.walkHeading = 0;
    let headingScore = -Infinity;
    best.freeRun.forEach((d, k) => { const sc = d + Math.cos(k * Math.PI / 8 - toCamera); if (sc > headingScore) { headingScore = sc; best.walkHeading = k * Math.PI / 8; } });
    best.freeRunAt = theta => best.freeRun[((Math.round(theta / (Math.PI / 8)) % 16) + 16) % 16];
    best.footprint = footprint; best.hiddenPoints ??= 0; best.coveredControls ??= 0; best.floorLevel = floorLevel;
    return best;
  }
  // B267 he is lit by the room he stands in, not by one studio light for every room: the picture's colours above and
  // below him, its brightest light as his key (usually behind him, so it rims him like a real backlight), a soft fill
  // from where the visitor stands, the picture's colour behind him wrapping his edges, and a reflection of the room
  // captured at his spot for his gold and pearl. Soft contact shadows sit under his planted feet and body, a faint
  // cast shadow falls away from the key light, and the portal's own glow lights him as he steps through it.
  let roomLamp = null;
  function roomLightRig(state) {
    const {flight, guardian, mount, spot} = state, h = spot.standHeight ?? 1.9, m = h / 1.9;
    const rim = new T.DirectionalLight('#ffffff', 0); scene.add(rim, rim.target);
    roomLamp = new T.PointLight('#ffc46b', 0, 0, 2); scene.add(roomLamp);
    const shade = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d');
      const g = k.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      k.fillStyle = g; k.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
    const blob = (w, d, opacity, parent = flight) => {
      const b = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: 0x000000, map: shade, transparent: true, opacity,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: false}));
      b.renderOrder = 4; b.userData.staarGuardianPart = true; b.userData.staarLightingOnly = true; b.position.y = .004; b.visible = false; parent.add(b); return b; };
    const body = blob(.62 * m, .44 * m, .46), cast = blob(.46 * m, 1.5 * m, 0, scene);
    const pelvis = guardian.getObjectByName('B230_QA_Joint_Pelvis');
    const feet = ['L', 'R'].map(s => guardian.getObjectByName('B230_QA_Joint_Foot_' + s)).filter(Boolean)
      .map(bone => ({bone, mesh: blob(.2 * m, .38 * m, 0), rest: Infinity}));
    const p = new T.Vector3(), w = new T.Vector3(), away = new T.Vector3(), floorY = () => mount.position.y + .005;
    let castDir = null;
    animated.push(() => {
      if (disposed) return;
      const shown = flight.visible && guardian.visible;
      (pelvis ?? guardian).getWorldPosition(w); p.copy(w); flight.worldToLocal(p);
      body.position.x = p.x; body.position.z = p.z; body.rotation.y = guardian.rotation.y; body.visible = shown;
      for (const f of feet) {
        f.bone.getWorldPosition(p); flight.worldToLocal(p); f.rest = Math.min(f.rest, p.y);
        const lift = Math.max(0, p.y - f.rest), k = 1 - Math.min(1, lift / (.14 * m));
        f.mesh.position.x = p.x; f.mesh.position.z = p.z; f.mesh.rotation.y = guardian.rotation.y;
        f.mesh.material.opacity = .62 * k; f.mesh.scale.setScalar(1 + lift * 2.5); f.mesh.visible = shown && k > .03;
      }
      if (castDir) { cast.position.set(w.x + castDir.x * .7 * m, floorY(), w.z + castDir.z * .7 * m); cast.visible = shown; }
      // the background's colour wraps his edges from behind, whichever way the camera looks at him
      away.subVectors(w, camera.position).setY(0).normalize();
      rim.target.position.copy(w); rim.position.copy(w).addScaledVector(away, 4).add(p.set(0, 1.8 * m, 0));
    });
    (async () => {
      const probe = exactWalk?.probeReady ? await exactWalk.probeReady : null;
      await exactWalk?.meshReady; if (disposed) return;
      const spotWorld = mount.getWorldPosition(new T.Vector3()), chest = spotWorld.clone().setY(spotWorld.y + h * .6);
      if (probe) {
        const tint = (c, sat, light) => { const col = new T.Color().setRGB(c[0], c[1], c[2], T.SRGBColorSpace), hsl = {}; col.getHSL(hsl); return col.setHSL(hsl.h, Math.min(1, hsl.s * sat), light); };
        const L = .2126 * probe.all[0] + .7152 * probe.all[1] + .0722 * probe.all[2];
        const hemi = sceneLights.hemi, [key, fill] = sceneLights.dirs;
        hemi.color.copy(tint(probe.top, 1, .66)); hemi.groundColor.copy(tint(probe.bottom, 1, .46)); hemi.intensity = 1.2 + 1.6 * L;
        if (key) { key.color.copy(tint(probe.key, 1, .74)); key.position.copy(exactWalk.eye).addScaledVector(probe.keyDir, 14); key.target.position.copy(chest); key.intensity = 4; }
        if (fill) { fill.color.copy(tint(probe.all, .6, .8)); fill.position.copy(exactWalk.eye).add(new T.Vector3(1.4, 2.4, .5)); fill.target.position.copy(chest); fill.intensity = 1.8 + 3 * L; }
        const at = chest.clone().project(exactWalk.pictureCamera), uv = [(at.x + 1) / 2, (1 - at.y) / 2].map(v => Math.min(1, Math.max(0, v)));
        rim.color.copy(tint(probe.sample(...uv), 1.4, .6)); rim.intensity = 4.5;
        if (key) { castDir = new T.Vector3().subVectors(chest, key.position).setY(0).normalize(); cast.rotation.y = Math.atan2(castDir.x, castDir.z); cast.material.opacity = .2; }
        guardianRegalia?.setRoomBrightness(L);
        report('room-light', {room: exactWalk.key, ambient: +L.toFixed(3), keyUV: probe.keyUV.map(v => +v.toFixed(3)), key: '#' + (key?.color.getHexString() ?? ''), rim: '#' + rim.color.getHexString(), sky: '#' + hemi.color.getHexString(), ground: '#' + hemi.groundColor.getHexString()});
      }
      // the room around him is what his gold and pearl reflect: the picture wrapped round him in a picture room, else
      // the built room captured once at his spot
      if (probe?.wrap) try {
        const wrap = new T.CanvasTexture(probe.wrap); wrap.colorSpace = T.SRGBColorSpace; wrap.mapping = T.EquirectangularReflectionMapping;
        const pmrem = new T.PMREMGenerator(renderer), target = pmrem.fromEquirectangular(wrap); pmrem.dispose(); wrap.dispose();
        scene.environment = target.texture; scene.environmentIntensity = 1.25;
        report('room-light-reflection', {room: exactWalk.key, from: 'picture'}); requestDraw(); return;
      } catch { renderer.setRenderTarget(null); }
      try {
        const cube = new T.WebGLCubeRenderTarget(128, {type: T.HalfFloatType}), cubeCamera = new T.CubeCamera(.05, 200, cube);
        cubeCamera.position.copy(chest);
        const hidden = []; scene.traverse(o => { if (o.visible && o.userData.staarGuardianPart) { o.visible = false; hidden.push(o); } });
        const shown = flight.visible; flight.visible = false;
        cubeCamera.update(renderer, scene);
        flight.visible = shown; for (const o of hidden) o.visible = true;
        const pmrem = new T.PMREMGenerator(renderer), target = pmrem.fromCubemap(cube.texture); pmrem.dispose(); cube.dispose();
        scene.environment = target.texture; scene.environmentIntensity = 1;
        report('room-light-reflection', {room: exactWalk?.key ?? world, from: 'room'});
      } catch { renderer.setRenderTarget(null); }
      requestDraw();
    })();
  }
  function roomGuardianArrival() {
    const state = roomGuardianFlight, {flight, guardian, wingPose} = state;
    guardian.traverse(node => { node.userData.staarGuardianPart = true; if (node.isMesh) node.renderOrder = 2; }); // B270: after the room's relief
    const land = () => {
      state.active = false;
      flight.visible = true; flight.position.set(0, 0, 0); flight.rotation.set(0, 0, 0);
      wingPose?.(true, 1);
      guardianArrivalPending = true;
      requestDraw();
    };
    if (reduced) { land(); return; }
    if (portalWalkIn(state, land)) return; // B266: he walks into the room through a portal
    // B277 for now he walks in the rooms and never flies there (the power flight is the hub's): without his walk
    // clips or the floor for steps he appears in a portal on his spot, and without even that he simply stands there.
    const height = state.spot?.standHeight ?? new T.Box3().setFromObject(guardian).getSize(new T.Vector3()).y;
    if (guardianFaceHome?.home && !TRAVEL.busy) { portalAppear(state, land, height); return; }
    report('guardian-travel', {phase: 'arrive', walked: false, reason: 'stood-on-spot'});
    land();
  }

  // B266 room-to-room travel. Every room is its own scene, so moving between rooms is a walk through a portal:
  // he walks into a portal beside him before the app opens the next room, and out of one into that room, to his
  // spot. Distances come from his own clips' root motion: start + n whole strides + stop, so the stride-matched
  // stop ends on his spot (no slide). Where the floor is too small for that, he arrives by the flight as before.
  const TRAVEL = {busy: false};
  const clipLength = (rm, name, k) => { const c = rm?.get(name); return c ? Math.abs(c.forward.at(-1) - c.forward[0]) * k : 0; };
  function guardianPortal(parent, at, heading, height) {
    const group = new T.Group(); group.position.copy(at); group.rotation.y = heading; parent.add(group);
    const r = height * .56, glow = {transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false};
    const ring = new T.Mesh(new T.TorusGeometry(r, height * .02, 12, 96), new T.MeshBasicMaterial({color: 0xffd27a, ...glow}));
    const halo = new T.Mesh(new T.TorusGeometry(r * 1.03, height * .06, 12, 96), new T.MeshBasicMaterial({color: 0xffa83d, ...glow}));
    const discMaterial = new T.ShaderMaterial({transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      uniforms: {t: {value: 0}, o: {value: 0}},
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float t,o;varying vec2 v;void main(){vec2 p=v-.5;float d=length(p)*2.,a=atan(p.y,p.x);' +
        'float s=.5+.5*sin(a*5.+d*13.-t*4.5);float m=smoothstep(1.,.72,d);gl_FragColor=vec4(vec3(1.,.83,.52)*(.3+.7*s*(1.-.55*d))*m*o,1.);}'});
    const disc = new T.Mesh(new T.CircleGeometry(r, 72), discMaterial);
    const pool = new T.Mesh(new T.CircleGeometry(r * .9, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: 0xffc46b, ...glow}));
    for (const m of [ring, halo, disc]) { m.position.y = r * 1.02; group.add(m); }
    pool.position.y = .01; group.add(pool);
    group.traverse(n => { n.userData.staarGuardianPart = true; n.userData.staarLightingOnly = true; n.renderOrder = 5; });
    const lampAt = new T.Vector3();
    const set = (k, time) => { ring.material.opacity = k; halo.material.opacity = .4 * k; pool.material.opacity = .35 * k;
      discMaterial.uniforms.o.value = .8 * k; discMaterial.uniforms.t.value = time; group.scale.setScalar(.5 + .5 * k);
      if (roomLamp) { group.updateMatrixWorld(true); roomLamp.position.copy(group.localToWorld(lampAt.set(0, r * 1.02, .12))); roomLamp.intensity = 7 * k * (.92 + .08 * Math.sin(time * 9)); } };
    set(0, 0);
    return {set, dispose: () => { if (roomLamp) roomLamp.intensity = 0; parent.remove(group); group.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); }); }};
  }
  // the portal must be in sight: a path that is clear underfoot can still start behind a painted surface of the room
  const sightRay = new T.Raycaster(), sightTo = new T.Vector3(), sightDir = new T.Vector3();
  const sightCam = new T.PerspectiveCamera();
  function portalInSight(state, x, z, height, home) {
    scene.updateMatrixWorld(true);
    // judged from the view the visitor will have: where he stands beside the picture (B261 side zone) the camera turns
    // to him as he arrives, so the portal must be in that view, not in the artwork's
    let view = camera;
    if (exactWalk?.guardian?.inHomeView === false && home) {
      camera.updateMatrixWorld(); sightCam.copy(camera); sightCam.position.copy(camera.position);
      sightCam.lookAt(state.flight.localToWorld(new T.Vector3(home.x, height * .55, home.z))); sightCam.updateMatrixWorld(); view = sightCam;
    }
    for (const h of [.62, .92]) { // the portal's upper half: its foot may be behind a painted counter, as his is
      state.flight.localToWorld(sightTo.set(x, height * h, z));
      const ndc = sightTo.clone().project(view); // on screen, clear of the edges and the controls
      if (ndc.z > 1 || Math.abs(ndc.x) > .72 || ndc.y < -.7 || ndc.y > .9) return false;
      sightDir.subVectors(sightTo, camera.position); const far = sightDir.length();
      sightRay.set(camera.position, sightDir.normalize()); sightRay.far = far - .15;
      const blocked = sightRay.intersectObjects(scene.children, true).some(({object: o}) => o.isMesh && o.visible &&
        !o.userData.staarGuardianPart && !o.userData.staarUnseen && !o.userData.staarLightingOnly && o.material?.colorWrite !== false);
      if (blocked) return false;
    }
    return true;
  }
  function travelPlan(state, candidates, need) {
    const base = state.mount.rotation.y;
    for (const phi of candidates) { const free = state.spot.freeRunAt(phi + base) - .25; const plan = need(free); if (plan) return {phi, ...plan}; }
    return null;
  }
  function portalWalkIn(state, land) {
    const face = guardianFaceHome, loco = guardianLocomotion;
    if (!face?.rootMotion || !loco || !state.spot?.freeRunAt || TRAVEL.busy) return false;
    const g = state.guardian, k = g.scale.x, rm = face.rootMotion;
    const S = clipLength(rm, 'BUILD236_WALK_START_BODY_QA', k), L = clipLength(rm, 'WALK_IN_PLACE_BODY_QA', k), P = clipLength(rm, 'BUILD236_WALK_STOP_BODY_QA', k);
    if (!(L > 0)) return false;
    const height = state.spot.standHeight ?? new T.Box3().setFromObject(g).getSize(new T.Vector3()).y;
    // from behind him first, so he walks out towards you; then the diagonals and the sides
    const dirs = [Math.PI, Math.PI - .4, Math.PI + .4, Math.PI - .8, Math.PI + .8, Math.PI / 2, -Math.PI / 2, Math.PI - 1.2, Math.PI + 1.2];
    // the longest whole-stride walk that fits; in a small room two steps out of the portal (start + stop) are enough
    const home0 = face.home, seen = (phi, d) => portalInSight(state, home0.x + Math.sin(phi) * d, home0.z + Math.cos(phi) * d, height, home0);
    let plan = null;
    for (const phi of dirs) { // the longest whole-stride walk that fits and starts in sight
      const free = state.spot.freeRunAt(phi + state.mount.rotation.y) - .25;
      for (let n = 3; n >= 1 && !plan; n--) { const d = S + n * L + P; if (d <= free && d >= height * .7 && seen(phi, d)) plan = {phi, n, d}; }
      if (plan) break;
    }
    // in a small room two steps out of the portal (start + stop) are enough
    if (!plan) for (const phi of dirs) { const d = S + P, free = state.spot.freeRunAt(phi + state.mount.rotation.y) - .25;
      if (d <= free && d >= height * .2 && seen(phi, d)) { plan = {phi, n: 0, d}; break; } }
    if (!plan) return portalAppear(state, land, height); // no room for steps: he appears in a portal on his spot
    TRAVEL.busy = true;
    const {phi, n, d} = plan, home = face.home.clone(), heading = phi + Math.PI;
    const start = home.clone().add(new T.Vector3(Math.sin(phi) * d, 0, Math.cos(phi) * d));
    const fx = Math.sin(heading), fz = Math.cos(heading), stopAt = S + n * L;
    state.active = false; state.flight.visible = true; state.flight.position.set(0, 0, 0); state.flight.rotation.set(0, 0, 0); state.wingPose?.(true, 1);
    g.position.set(start.x, home.y, start.z); g.rotation.y = heading; g.visible = false;
    const portal = guardianPortal(state.flight, new T.Vector3(start.x, 0, start.z), heading, height);
    face.setTravelAllowed(d + .05);
    let t0 = null, walking = false, stopping = false, turnFrom = null, turnT = 0, closed = false, finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      const miss = Math.hypot(g.position.x - home.x, g.position.z - home.z), along = (g.position.x - home.x) * fx + (g.position.z - home.z) * fz;
      // the stride-matched stop overshoots by a fixed few centimetres (its cross-fade): his mark moves to where his
      // feet planted rather than sliding him back (no foot skate)
      if (miss < .3) face.home.set(g.position.x, face.home.y, g.position.z); else { g.position.x = home.x; g.position.z = home.z; }
      face.setTravelAllowed(null); TRAVEL.busy = false; if (!closed) portal.dispose();
      report('guardian-travel', {phase: 'arrive', walked: true, strides: n, meters: +d.toFixed(2), fromYaw: +phi.toFixed(2), missMeters: +miss.toFixed(3), pastMarkMeters: +along.toFixed(3)});
      land();
    };
    animated.push(time => {
      if (finished || disposed) return;
      t0 ??= time; const u = time - t0;
      if (!closed) portal.set(Math.min(1, u / .55) * (walking ? Math.max(0, 1 - Math.max(0, u - 1.4) / .6) : 1), time);
      if (!closed && walking && u > 2.05) { closed = true; portal.dispose(); }
      if (!walking && u >= .45) { walking = true; g.visible = true; loco.setMode('walk'); }
      if (walking && !stopping) {
        const travelled = (g.position.x - start.x) * fx + (g.position.z - start.z) * fz;
        if (travelled >= stopAt - .02) { stopping = true; loco.setMode('idle'); }
      }
      if (stopping && loco.snapshot().phase === 'idle') {
        // a side entry ends with a short turn to face you
        turnFrom ??= g.rotation.y; turnT = Math.min(1, turnT + 1 / 30);
        const dy = Math.atan2(Math.sin(-turnFrom), Math.cos(-turnFrom));
        g.rotation.y = turnFrom + dy * turnT * turnT * (3 - 2 * turnT);
        if (turnT >= 1 || Math.abs(dy) < .03) { g.rotation.y = 0; finish(); }
      }
      if (u > 12) finish();
      requestDraw();
    });
    return true;
  }
  function portalAppear(state, land, height) {
    TRAVEL.busy = true;
    const g = state.guardian, home = guardianFaceHome.home;
    state.active = false; state.flight.visible = true; state.flight.position.set(0, 0, 0); state.flight.rotation.set(0, 0, 0); state.wingPose?.(true, 1);
    g.visible = false;
    const portal = guardianPortal(state.flight, new T.Vector3(home.x, 0, home.z), 0, height);
    let t0 = null, finished = false;
    animated.push(time => {
      if (finished || disposed) return;
      t0 ??= time; const u = time - t0;
      portal.set(u < .6 ? u / .6 : Math.max(0, 1 - (u - 1.1) / .6), time);
      if (u >= .5) g.visible = true;
      if (u >= 1.75) { finished = true; portal.dispose(); TRAVEL.busy = false;
        report('guardian-travel', {phase: 'arrive', walked: false, reason: 'appeared-in-portal'}); land(); }
      requestDraw();
    });
    return true;
  }
  function guardianWalkOut(to, retried = false) {
    // he finishes the step he is in first (stride-matched stop), then walks out
    if (!retried && guardianLocomotion && roomGuardianFlight && !roomGuardianFlight.active && !TRAVEL.busy && guardianLocomotion.snapshot().phase !== 'idle') {
      guardianLocomotion.setMode('idle'); let t0 = null, sent = false;
      animated.push(time => { if (sent || disposed) return; t0 ??= time;
        if (guardianLocomotion.snapshot().phase === 'idle' || time - t0 > 2.5) { sent = true; guardianWalkOut(to, true); } });
      return;
    }
    const done = reason => report('guardian-exit-done', {to, walked: reason === 'walked', reason});
    const state = roomGuardianFlight, face = guardianFaceHome, loco = guardianLocomotion;
    if (world === 'hub') return done('hub');
    if (reduced) return done('reduced-motion');
    if (!state || state.active || TRAVEL.busy || !face?.rootMotion || !loco || loco.snapshot().phase !== 'idle' || !state.spot?.freeRunAt)
      return done('not-ready:' + (!state ? 'no-guardian' : state.active ? 'arriving' : TRAVEL.busy ? 'busy' : !face?.rootMotion ? 'no-root-motion' : !loco ? 'no-locomotion' : loco.snapshot().phase !== 'idle' ? 'moving' : 'no-floor-map'));
    const g = state.guardian, k = g.scale.x, rm = face.rootMotion;
    const S = clipLength(rm, 'BUILD236_WALK_START_BODY_QA', k), L = clipLength(rm, 'WALK_IN_PLACE_BODY_QA', k);
    const height = state.spot.standHeight ?? new T.Box3().setFromObject(g).getSize(new T.Vector3()).y, reach = S + L * .75;
    // he turns round and walks away into a portal behind him (you see him go); else to the side
    const plan = travelPlan(state, [Math.PI, Math.PI - .5, Math.PI + .5, Math.PI / 2, -Math.PI / 2, Math.PI - 1.1, Math.PI + 1.1], free => free >= reach + .3 ? {} : null)
      ?? travelPlan(state, [Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI - .5, Math.PI + .5], free => free >= S + .3 ? {short: true} : null);
    if (!plan) return done('floor-too-small');
    TRAVEL.busy = true;
    const heading = plan.phi, from = g.rotation.y, x0 = g.position.x, z0 = g.position.z, step = plan.short ? S : reach;
    const portal = guardianPortal(state.flight, new T.Vector3(x0 + Math.sin(heading) * step, 0, z0 + Math.cos(heading) * step), heading, height);
    let t0 = null, walking = false, gone = false, goneAt = 0, finished = false;
    const finish = reason => {
      if (finished) return; finished = true; portal.dispose(); face.setTravelAllowed(null); TRAVEL.busy = false; done(reason);
      // if the app does not leave the room after all, he comes back through a portal
      setTimeout(() => {
        if (disposed || g.visible || !roomGuardianFlight) return;
        g.position.copy(face.home); g.rotation.y = 0;
        if (!portalWalkIn(roomGuardianFlight, () => { guardianArrivalPending = true; requestDraw(); })) g.visible = true;
      }, 6000);
    };
    animated.push(time => {
      if (finished || disposed) return;
      t0 ??= time; const u = time - t0;
      portal.set(gone ? Math.max(0, 1 - (u - goneAt) / .45) : Math.min(1, u / .5), time);
      if (!walking) { // turn to the portal
        const dy = Math.atan2(Math.sin(heading - from), Math.cos(heading - from)), e = Math.min(1, u / (.35 + .5 * Math.abs(dy) / Math.PI));
        g.rotation.y = from + dy * e * e * (3 - 2 * e);
        if (e >= 1) { walking = true; face.setTravelAllowed(reach + L); loco.setMode('walk'); }
      } else if (!gone) {
        const travelled = (g.position.x - x0) * Math.sin(heading) + (g.position.z - z0) * Math.cos(heading);
        if (travelled >= step - .05) { gone = true; goneAt = u; g.visible = false; loco.setMode('idle'); }
      } else if (u - goneAt > .5) finish('walked');
      if (u > 6) finish('timeout');
      requestDraw();
    });
  }

  function hubPortalEnergy(a, b, i) {
    // Portal surface: swirling vortex, sparkles, rim light and an iris that opens on
    // ignition. If locked artwork is bundled it sits in the centre, contain-fit
    // (never cropped or stretched).
    return hubShader(`uniform vec3 uA,uB;uniform vec2 uSize;uniform float uOpen,uFocus,uFlash,uHasMap,uMapAspect,uSeed;uniform sampler2D uMap;varying vec2 vPos;
      void main(){float inside=-archSdf(vPos,uSize.x,uSize.y);
        vec2 q=(vPos-vec2(0.,uSize.y*.52))/uSize.x;float rad=length(q),ang=atan(q.y,q.x);
        float t=uTime+uSeed;
        float fil=pow(.5+.5*sin(ang*3.+rad*11.-t*1.1),5.)*smoothstep(1.05,.08,rad);
        float n=fbm(vec2(ang*1.6+t*.06,rad*3.4-t*.32)+uSeed);
        vec3 col=mix(uB*.05,uA*.2,smoothstep(1.,0.,rad));
        col+=uA*(fil*.5+n*n*.42)+uB*pow(n,3.)*.55;
        col+=mix(uA,vec3(1.),.55)*exp(-rad*rad*16.)*.6;
        vec2 sp=vPos*8.;float sh=hash12(floor(sp)+uSeed*7.);
        col+=vec3(1.)*step(.93,sh)*smoothstep(.4,0.,length(fract(sp)-.5))*pow(max(0.,sin(t*2.6+sh*50.)),10.);
        if(uHasMap>.5){float bw=uSize.x*.86,bh=bw/uMapAspect;
          if(bh>uSize.y*.6){bh=uSize.y*.6;bw=bh*uMapAspect;}
          vec2 auv=(vPos-vec2(0.,uSize.y*.5))/vec2(bw,bh)+.5;
          float inBox=step(0.,auv.x)*step(auv.x,1.)*step(0.,auv.y)*step(auv.y,1.);
          float soft=smoothstep(0.,.035,auv.x)*smoothstep(1.,.965,auv.x)*smoothstep(0.,.05,auv.y)*smoothstep(1.,.95,auv.y);
          vec3 art=texture2D(uMap,clamp(auv,0.,1.)).rgb;
          col=mix(col,art*(.6+.48*uFocus),inBox*soft);
          col+=mix(uA,vec3(1.),.4)*inBox*(1.-soft)*.35;}
        col+=mix(uA,vec3(1.),.4)*exp(-inside*6.5)*(.45+.7*uFocus);
        float front=uOpen*1.45;
        float open=smoothstep(front,front-.14,rad);
        float iris=exp(-pow((rad-front)*12.,2.))*(1.-uOpen)*step(.001,uOpen);
        vec3 closed=vec3(.01,.012,.02)+uA*exp(-inside*8.)*.08;
        col=mix(closed,col,open)+mix(uA,vec3(1.),.6)*iris*1.6;
        col*=mix(.5,1.1,uFocus);
        col+=mix(uA,vec3(1.),.75)*uFlash*.85;
        gl_FragColor=vec4(col,1.);}`,
      {uA: {value: new T.Color(a)}, uB: {value: new T.Color(b)}, uSize: {value: new T.Vector2(HUB_PORTAL.w, HUB_PORTAL.h)},
        uOpen: {value: reduced ? 1 : 0}, uFocus: {value: 0}, uFlash: {value: 0}, uHasMap: {value: 0}, uMapAspect: {value: 16 / 9},
        uSeed: {value: i * 3.71}, uMap: {value: null}});
  }

  function hubBuildPortals(floorRef) {
    const {w, h, rim, lift} = HUB_PORTAL;
    const outline = (width, height, y0, path) => {
      const r = width / 2, top = y0 + height - r;
      path.moveTo(-r, y0); path.lineTo(r, y0); path.lineTo(r, top); path.absarc(0, top, r, 0, Math.PI, false); path.lineTo(-r, y0);
      return path;
    };
    const frameShape = outline(w + rim * 2, h + rim * 2, -rim, new T.Shape()); frameShape.holes.push(outline(w, h, 0, new T.Path()));
    const frameGeo = new T.ExtrudeGeometry(frameShape, {depth: .16, bevelEnabled: true, bevelThickness: .05, bevelSize: .045, bevelSegments: 3, curveSegments: 36}).translate(0, 0, -.08);
    const trimShape = outline(w + .02, h + .02, -.01, new T.Shape()); trimShape.holes.push(outline(w - .12, h - .12, .06, new T.Path()));
    const trimGeo = new T.ExtrudeGeometry(trimShape, {depth: .2, bevelEnabled: false, curveSegments: 36}).translate(0, 0, -.1);
    const glassGeo = new T.ShapeGeometry(outline(w, h, 0, new T.Shape()), 36);
    const haloGeo = new T.PlaneGeometry(w + 5.2, h + 4.4).translate(0, h / 2, 0);
    const plateGeo = new T.PlaneGeometry(2.9, 2.9 * 208 / 1024);
    const pedestalGeo = new T.CylinderGeometry(1.15, 1.32, .24, 56);
    const pedRingGeo = new T.TorusGeometry(1.2, .028, 8, 96), pedGoldGeo = new T.TorusGeometry(1.33, .03, 8, 96);
    const columnFor = height => new T.CylinderGeometry(.95, 1.12, height, 40, 1, true);
    const archColumn = lift - rim - .05 - .24, cardColumn = HUB_CARD.lift - .05 - .24;
    const archColumnGeo = columnFor(archColumn), cardColumnGeo = columnFor(cardColumn);
    // Touch target: one generous invisible plane per portal (2 triangles) covering
    // the pedestal, the portal and its nameplate. A finger never has to hit a thin
    // chrome edge, and a tap tests 22 triangles instead of tens of thousands.
    const proxyMat = new T.MeshBasicMaterial({side: T.DoubleSide, visible: false});
    const hubBackGlass = new T.MeshStandardMaterial({color: '#0b0e15', metalness: .9, roughness: .24, envMapIntensity: .9});
    const loader = new T.TextureLoader();
    const haloMaterial = (accent, width, height, rimWidth) => hubShader(`uniform vec3 uA;uniform vec2 uSize;uniform float uRim,uGlow;varying vec2 vPos;
        void main(){float d=archSdf(vPos-vec2(0.,-uRim),uSize.x+2.*uRim,uSize.y+2.*uRim);float o=max(d,0.);
          float g=(exp(-o*2.6)*.85+exp(-o*.8)*.32)*smoothstep(2.4,1.,o)*step(-.05,d);
          gl_FragColor=vec4(uA*g*uGlow*(.9+.1*sin(uTime*1.7+vPos.y*.6)),1.);}`,
      {uA: {value: accent.clone()}, uSize: {value: new T.Vector2(width, height)}, uRim: {value: rimWidth}, uGlow: {value: 0}}, {material: hubAdditive});

    // Approved portal illustration on a floating card: chrome sheen sweep, twinkling
    // diamonds, an accent halo that follows the arch, and a scan-line reveal when the
    // portal ignites. Seen from behind it is dark metal, so no portal looks hollow.
    function cardPortal(portal, src, i) {
      portal.lift = HUB_CARD.lift; portal.mid = HUB_CARD.height * .5;
      const cardMat = hubShader(`uniform sampler2D uMap;uniform vec3 uA;uniform float uOpen,uFocus,uFlash,uSeed,uLoaded;varying vec2 vUv;
        void main(){vec4 t=texture2D(uMap,vUv);vec3 col=t.rgb;float a=t.a*uLoaded;
          float l=max(col.r,max(col.g,col.b)),sat=l-min(col.r,min(col.g,col.b));
          if(gl_FrontFacing){
            float chrome=smoothstep(.42,.85,l)*(1.-smoothstep(.1,.32,sat));
            float sweep=fract(uTime*.09+uSeed*.13)*3.2-1.1;
            col+=vec3(1.)*chrome*exp(-pow((vUv.x*.9+vUv.y*.55-sweep)*6.5,2.))*.42;
            float h=hash12(floor(vUv*vec2(96.,88.))+uSeed);
            col+=vec3(1.)*smoothstep(.8,.97,l)*pow(max(0.,sin(uTime*(1.8+2.6*h)+h*40.)),14.)*.85;
            col*=mix(.58,1.06,uFocus);
            col+=mix(uA,vec3(1.),.7)*uFlash*.55;
          }else{col=vec3(.05,.055,.07)+uA*.1*(1.-a);}
          float edge=uOpen*1.3-.12;
          float shown=smoothstep(edge,edge-.06,vUv.y);
          float scan=exp(-pow((vUv.y-edge)*38.,2.))*step(.002,uOpen)*(1.-step(.999,uOpen))*step(.08,t.a);
          col+=mix(uA,vec3(1.),.5)*scan*2.;
          gl_FragColor=vec4(col,clamp(a*shown+scan*.7*uLoaded,0.,1.));}`,
        {uMap: {value: null}, uA: {value: portal.accent.clone()}, uOpen: {value: reduced ? 1 : 0}, uFocus: {value: 0},
          uFlash: {value: 0}, uSeed: {value: i * 3.71}, uLoaded: {value: 0}},
        {material: {transparent: true, depthWrite: false, side: T.DoubleSide}});
      let haloMat = null;
      loader.load(src, texture => {
        if (disposed) { texture.dispose(); return; }
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        const height = HUB_CARD.height, width = height * texture.image.width / Math.max(1, texture.image.height);
        const card = new T.Mesh(new T.PlaneGeometry(width, height).translate(0, height / 2, 0), cardMat);
        card.renderOrder = 2; portal.lifted.add(card);
        haloMat = haloMaterial(portal.accent, width * .9, height * .93, 0);
        const halo = new T.Mesh(new T.PlaneGeometry(width + 4.6, height + 4).translate(0, height / 2, 0), haloMat);
        halo.position.z = -.25; halo.renderOrder = 1; portal.lifted.add(halo);
        cardMat.uniforms.uMap.value = texture; cardMat.uniforms.uLoaded.value = 1;
        // Fit the touch target to this card's real width (capped short of the neighbours).
        if (portal.proxy) portal.proxy.scale.x = Math.min(6.2, width + .4) / HUB_CARD.proxyWidth;
        if (hubLoopReady) requestDraw();
      }, undefined, () => { /* an undecodable card leaves the pedestal glowing on its own */ });
      portal.apply = (ig, f, flash) => {
        cardMat.uniforms.uOpen.value = ig; cardMat.uniforms.uFocus.value = f; cardMat.uniforms.uFlash.value = flash;
        if (haloMat) haloMat.uniforms.uGlow.value = ig * (.22 + .75 * f) + flash * 1.2;
      };
      return HUB_CARD.proxyWidth;
    }

    // Procedural fallback when no illustration is bundled: chrome arch with gold trim,
    // energy surface, nameplate and halo.
    function archPortal(portal, accentA, accentB, i) {
      portal.lift = lift; portal.mid = h * .5;
      const {lifted} = portal;
      lifted.add(new T.Mesh(frameGeo, hubChrome));
      lifted.add(new T.Mesh(trimGeo, hubGoldTrim));
      const energy = hubPortalEnergy(accentA, accentB, i);
      const glass = new T.Mesh(glassGeo, energy); glass.position.z = -.02; lifted.add(glass);
      const back = new T.Mesh(glassGeo, hubBackGlass); back.rotation.y = Math.PI; back.position.z = -.07; lifted.add(back); // no hollow frames from behind
      const haloMat = haloMaterial(portal.accent, w, h, rim);
      const halo = new T.Mesh(haloGeo, haloMat); halo.position.z = -.2; halo.renderOrder = 1; lifted.add(halo);
      const plateMat = new T.MeshBasicMaterial({map: hubNameplateTexture(names[i], accentA), transparent: true, toneMapped: false, opacity: reduced ? 1 : 0});
      const plate = new T.Mesh(plateGeo, plateMat); plate.position.set(0, .44, .2); plate.renderOrder = 3; lifted.add(plate);
      portal.apply = (ig, f, flash) => {
        energy.uniforms.uOpen.value = ig; energy.uniforms.uFocus.value = f; energy.uniforms.uFlash.value = flash;
        haloMat.uniforms.uGlow.value = ig * (.35 + 1.05 * f) + flash * 1.4;
        plateMat.opacity = hubClamp(ig * 1.4 - .2, 0, 1) * (.72 + .28 * f);
      };
      return w + 1.3;
    }

    ids.forEach((id, i) => {
      const alpha = Math.PI - i * HUB_STEP; // portal 0 opposite the camera; order runs left → right
      const group = new T.Group(); group.position.set(Math.sin(alpha) * HUB_RING, 0, Math.cos(alpha) * HUB_RING);
      group.rotation.y = alpha + Math.PI; scene.add(group); // face the stage
      floorRef.portalPos[i].set(group.position.x, group.position.z, 0);
      const [accentA, accentB] = HUB_ACCENTS[id] || ['#bfe6ff', '#f0d49a'];
      const lifted = new T.Group(); group.add(lifted);
      const portal = {id, index: i, group, lifted, accent: new T.Color(accentA), lift, mid: h * .5,
        yaw: -i * HUB_STEP, ignite: reduced ? 1 : 0, flash: 0, focus: 0, phase: hubHash(i * 5.3) * 6.28};
      const art = window.STAAR_PORTAL_ARTWORK?.[id];
      const isCard = typeof art === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(art);
      const proxyWidth = isCard ? cardPortal(portal, art, i) : archPortal(portal, accentA, accentB, i);
      lifted.position.y = portal.lift;
      const pedestal = new T.Mesh(pedestalGeo, hubChrome); pedestal.position.y = .12; group.add(pedestal);
      portal.pedRingMat = new T.MeshBasicMaterial({color: portal.accent.clone(), toneMapped: false});
      const pedRing = new T.Mesh(pedRingGeo, portal.pedRingMat); pedRing.rotation.x = Math.PI / 2; pedRing.position.y = .245; group.add(pedRing);
      const pedGold = new T.Mesh(pedGoldGeo, hubGold); pedGold.rotation.x = Math.PI / 2; pedGold.position.y = .02; group.add(pedGold);
      portal.columnMat = hubShader(`uniform vec3 uA;uniform float uPower;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
        void main(){float f=abs(dot(normalize(vN),normalize(vV)));
          float rise=.6+.4*sin(vUv.y*20.-uTime*3.);
          gl_FragColor=vec4(uA*(pow(f,2.)*.25+pow(1.-f,3.)*.6)*rise*(1.-vUv.y*.5)*uPower,1.);}`,
        {uA: {value: portal.accent.clone()}, uPower: {value: reduced ? .6 : 0}}, {material: {...hubAdditive, side: T.DoubleSide}});
      const columnHeight = isCard ? cardColumn : archColumn;
      const column = new T.Mesh(isCard ? cardColumnGeo : archColumnGeo, portal.columnMat); column.position.y = .24 + columnHeight / 2; group.add(column);
      const proxyHeight = portal.lift + (isCard ? HUB_CARD.height + .5 : h + rim + .7);
      const proxy = new T.Mesh(new T.PlaneGeometry(proxyWidth, proxyHeight), proxyMat); proxy.position.set(0, proxyHeight / 2, .15);
      proxy.userData = {action: 'world:' + id, label: names[i], index: i};
      group.add(proxy); clickable.push(proxy); hubProxies.push(proxy);
      portal.proxy = proxy; hubPortals.push(portal);
    });
  }

  function hubInterface() {
    // In-page caption: ‹ focused world › with 46 px targets. Sits above the React
    // Native control row (14.2% of the height, or the safe area + 94 px).
    const style = document.createElement('style');
    style.textContent = `
      html,body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}
      body.hub-immersive header{display:none}
      body.hub-immersive footer{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;margin:-1px;padding:0;border:0}
      #hub-caption{position:absolute;left:50%;bottom:max(14.2vh,calc(env(safe-area-inset-bottom,0px) + 94px));transform:translate(-50%,12px);display:flex;align-items:center;gap:10px;opacity:0;transition:opacity .55s ease,transform .55s ease;pointer-events:none;z-index:4}
      #hub-caption.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
      #hub-caption button{background:rgba(10,12,20,.6);border:1px solid rgba(232,211,164,.55);color:#f4efe4;border-radius:999px;min-height:46px;min-width:46px;padding:0;font:500 26px/1 ${HUB_FONT};-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 0 18px rgba(232,200,140,.16),inset 0 1px 0 rgba(255,255,255,.16);touch-action:manipulation}
      #hub-caption button:active{transform:scale(.96)}
      #hub-name{min-width:210px!important;padding:9px 22px!important;display:flex;flex-direction:column;align-items:center;gap:4px}
      #hub-name b{font:700 15px/1.1 ${HUB_FONT};letter-spacing:.2em;background:linear-gradient(180deg,#fff,#d9dee8 55%,#a9b2c2);-webkit-background-clip:text;background-clip:text;color:transparent;transition:opacity .16s ease}
      #hub-name small{font:600 9.5px/1 ${HUB_FONT};letter-spacing:.14em;color:#e9cf96;white-space:nowrap;transition:opacity .16s ease}
      #hub-caption.swap b,#hub-caption.swap small{opacity:0}
      @media (prefers-reduced-motion:reduce){#hub-caption,#hub-name b,#hub-name small{transition:none}}`;
    document.head.append(style);
    document.body.classList.add('hub-immersive');
    // Lock page zoom: pinch belongs to the 3D camera, not to WKWebView scaling.
    document.querySelector('meta[name="viewport"]')?.setAttribute('content',
      'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover');
    document.addEventListener('gesturestart', e => e.preventDefault());
    const caption = document.createElement('div'); caption.id = 'hub-caption';
    const button = (id, label, aria) => {
      const b = document.createElement('button'); b.id = id; b.type = 'button'; b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria); return b;
    };
    const prev = button('hub-prev', '‹', 'Previous world'), next = button('hub-next', '›', 'Next world'), name = button('hub-name', '');
    const title = document.createElement('b'), hint = document.createElement('small');
    hint.textContent = 'SWIPE TO TURN · TAP TO ENTER'; name.append(title, hint);
    caption.append(prev, name, next); document.body.append(caption);
    const status = document.querySelector('#status');
    let shown = -1, swapTimer = 0;
    return {
      bind(rig) {
        prev.addEventListener('click', () => rig.step(-1));
        next.addEventListener('click', () => rig.step(1));
        name.addEventListener('click', () => rig.enterFocused());
        addEventListener('keydown', e => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === 'ArrowRight') { rig.step(1); e.preventDefault(); }
          else if (e.key === 'ArrowLeft') { rig.step(-1); e.preventDefault(); }
        });
      },
      show() { caption.classList.add('on'); },
      set(i) {
        if (i === shown) return; shown = i;
        const apply = () => { title.textContent = names[i].toUpperCase(); name.setAttribute('aria-label', 'Enter ' + names[i]); caption.classList.remove('swap'); };
        clearTimeout(swapTimer);
        if (reduced || !title.textContent) apply(); else { caption.classList.add('swap'); swapTimer = setTimeout(apply, 150); }
      },
      announce(i) { if (status) status.textContent = names[i] + ', ' + (i + 1) + ' of ' + ids.length + '. Swipe to turn the ring; tap a portal to enter.'; },
      interacted() { hint.textContent = 'TAP PORTAL TO ENTER'; },
    };
  }

  function createHubRig(ui, floorRef, rings) {
    const N = ids.length;
    const st = {yaw: 0, vel: 0, target: 0, focus: 0, dist: HUB_CAM.dist, distTarget: HUB_CAM.dist, look: 0, lookTarget: 0,
      push: 1, pulse: 0, intro: !reduced, introT: 0, dragging: false, live: -1, lastEnter: -1e9, power: reduced ? 1 : 0};
    const indexFor = yaw => ((Math.round(-yaw / HUB_STEP) % N) + N) % N;
    const yawFor = (i, from) => { const base = -i * HUB_STEP; return base + Math.PI * 2 * Math.round((from - base) / (Math.PI * 2)); };
    const ray = new T.Raycaster(), ndc = new T.Vector2(), probe = new T.Vector3();
    const shown = object => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };
    const draw = () => { if (hubLoopReady) requestDraw(); };
    const chaseLook = new T.Vector3(), chaseFrom = new T.Vector3(), chaseTo = new T.Vector3();
    // the dive chase pose, from the stage mount's frame into world space
    const hubChase = c => ({pos: hubStage.mount.localToWorld(c.pos.clone()), look: hubStage.mount.localToWorld(c.look.clone()), w: c.w});

    function focus(i, velocity = 0) {
      i = ((i % N) + N) % N; st.focus = i; st.target = yawFor(i, st.yaw);
      if (reduced) { st.yaw = st.target; st.vel = 0; } else st.vel = velocity;
      ui.set(i); ui.announce(i); report('focus', {action: 'world:' + ids[i]}); draw();
    }
    function enter(i) {
      const now = performance.now(); if (now - st.lastEnter < 900) return; st.lastEnter = now;
      const portal = hubPortals[i]; portal.flash = 1; if (!reduced) st.push = 0;
      if (hubPowerFlight && !reduced && !st.diving && hubGuardianFlight && !hubGuardianFlight.active && hubStage.guardian) { // B277: the Guardian dives into the portal, then the app opens the world
        st.diving = true;
        const seq = hubPowerFlight.pf.depart(hubDiveTarget(portal)); let t0 = null, sent = false;
        // the hub camera follows him from behind and to the side (the side it is already on), then returns
        const side = diveChaseSide(seq, hubStage.mount.worldToLocal(camera.getWorldPosition(new T.Vector3())));
        const pose = {pos: new T.Vector3(), look: new T.Vector3(), w: 0};
        animated.push(function dive(time) {
          t0 ??= time; const t = time - t0;
          if (t < seq.duration) hubPowerFlight.pf.play(seq, t);
          st.chase = hubChase(diveChase(seq, t, side, pose));
          if (!sent && t >= seq.duration - .15) { sent = true; report('select', {action: 'world:' + portal.id}); }
          if (t >= seq.duration + 1.4) { // if the app did not leave the hub, he returns to the pedestal
            const k = animated.indexOf(dive); if (k >= 0) animated.splice(k, 1);
            st.chase = null; hubPowerFlight.pf.rest(); hubPowerFlight.occupy(); st.diving = false; draw();
          }
        });
        draw(); return;
      }
      report('select', {action: 'world:' + portal.id}); draw();
    }
    const skipIntro = () => { if (st.intro) { st.introT = HUB_INTRO_SECONDS; update(0); } };
    function step(direction) { skipIntro(); ui.interacted(); focus(st.focus + direction); }
    function enterFocused() { enter(st.focus); }
    function trackPortal(i) {
      // Approved model only: glance toward the portal's on-screen bearing, projected
      // onto the camera plane so the neck never twists toward the portal behind him.
      if (!guardianHeadTracking?.ready) return;
      hubPortals[i].lifted.getWorldPosition(probe); probe.y += hubPortals[i].mid * 1.1;
      camera.updateMatrixWorld(); probe.applyMatrix4(camera.matrixWorldInverse); probe.z = 0; probe.applyMatrix4(camera.matrixWorld);
      guardianHeadTracking.setTargetWorld(probe);
    }
    // What the eye sees at this point of the screen: a ring card, or the Guardian / pedestal in front of it.
    function pickNdc(x, y) {
      ndc.set(x, y); scene.updateMatrixWorld(true); camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
      const card = ray.intersectObjects(hubProxies, false)[0];
      const solids = [hubStage.proxy]; if (hubStage.guardian) solids.push(hubStage.guardian);
      const front = ray.intersectObjects(solids, true).find(hit => hit.object === hubStage.proxy || shown(hit.object));
      if (front && (!card || front.distance < card.distance)) return 'stage';
      return card ? card.object.userData.index : null;
    }
    function pick(clientX, clientY) {
      const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return null;
      const hit = pickNdc((clientX - r.left) / r.width * 2 - 1, -(clientY - r.top) / r.height * 2 + 1);
      if (hit !== null) return hit;
      // Forgiving fallback for small on-screen portals (landscape, iPad split view).
      let best = null, bestDistance = Math.max(28, Math.min(r.width, r.height) * .06);
      for (const portal of hubPortals) {
        portal.lifted.getWorldPosition(probe); probe.y += portal.mid;
        probe.applyMatrix4(camera.matrixWorldInverse); if (probe.z > -.5) continue;
        probe.applyMatrix4(camera.projectionMatrix);
        const d = Math.hypot((probe.x + 1) / 2 * r.width + r.left - clientX, (1 - probe.y) / 2 * r.height + r.top - clientY);
        if (d < bestDistance) { best = portal.index; bestDistance = d; }
      }
      return best;
    }
    if (window.STAAR_GUARDIAN_QA === true) hubPortalQa = () => {
      // QA only: for every ring card, the visible point nearest its centre (a point where pickNdc sees this card,
      // not the Guardian, the pedestal or another card), in page pixels; null when no part of it can be seen.
      const r = canvas.getBoundingClientRect(), p = new T.Vector3(), c = new T.Vector3();
      scene.updateMatrixWorld(true); camera.updateMatrixWorld();
      return {intro: st.intro, focus: st.focus, cards: hubPortals.map(portal => {
        const lit = !st.intro || portal.ignite >= .25, g = portal.proxy.geometry.parameters;
        portal.proxy.localToWorld(c.set(0, 0, 0)).project(camera);
        let best = null;
        if (lit) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 10; j++) {
          portal.proxy.localToWorld(p.set((i / 8 - .5) * g.width * .92, (j / 10 - .5) * g.height * .92, 0)).project(camera);
          if (p.z > 1 || Math.abs(p.x) > .96 || Math.abs(p.y) > .96 || pickNdc(p.x, p.y) !== portal.index) continue;
          const d = Math.hypot((p.x - c.x) * r.width, (p.y - c.y) * r.height);
          if (!best || d < best.d) best = {d, x: (p.x + 1) / 2 * r.width + r.left, y: (1 - p.y) / 2 * r.height + r.top};
        }
        return {id: portal.id, index: portal.index, ignite: portal.ignite, visible: Boolean(best), x: best?.x ?? null, y: best?.y ?? null,
          centreHidden: Boolean(best) && best.d > 4};
      })};
    };
    function tap(x, y) {
      const target = pick(x, y);
      const intendedPortal = typeof target === 'number' && (!st.intro || hubPortals[target].ignite >= .25);
      skipIntro(); draw();
      if (target === 'stage') { st.pulse = 1; draw(); return; }
      if (!intendedPortal) return;
      ui.interacted();
      enter(target);
    }

    // Touch: one finger turns the ring (with inertia and snap), two fingers pinch the
    // camera closer. A tap counts only for a single short, still touch, so lifting
    // the resting finger of a pinch can never open a portal by accident.
    const pointers = new Map(); let gesture = null;
    const slop = () => Math.max(9, Math.min(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight) * .022);
    const spread = () => { const [a, b] = [...pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    canvas.addEventListener('pointerdown', e => {
      if (disposed || (e.pointerType === 'mouse' && e.button !== 0)) return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* capture is best effort in WKWebView */ }
      pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      const now = e.timeStamp || performance.now();
      if (pointers.size === 1) { gesture = {x0: e.clientX, y0: e.clientY, t0: now, x: e.clientX, y: e.clientY, t: now, moved: false, multi: false, vel: 0}; st.vel = 0; }
      else if (gesture) { gesture.multi = true; gesture.spread0 = spread(); gesture.dist0 = st.distTarget; st.dragging = false; }
      draw();
    });
    canvas.addEventListener('pointermove', e => {
      const point = pointers.get(e.pointerId); if (!point || !gesture) return;
      point.x = e.clientX; point.y = e.clientY;
      if (st.intro) {
        if (pointers.size < 2 && Math.hypot(e.clientX - gesture.x0,e.clientY - gesture.y0) <= slop()) return;
        skipIntro();
      }
      const now = e.timeStamp || performance.now();
      if (pointers.size >= 2) {
        const d = spread();
        if (gesture.spread0 > 0 && d > 0) st.distTarget = hubClamp(gesture.dist0 * gesture.spread0 / d, HUB_CAM.minDist, HUB_CAM.maxDist);
        draw(); return;
      }
      if (gesture.multi) return; // the finger left over after a pinch never drags or taps
      if (!gesture.moved && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) > slop()) { gesture.moved = true; st.dragging = true; ui.interacted(); }
      if (gesture.moved) {
        const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y, dt = Math.max(.001, (now - gesture.t) / 1000);
        const k = HUB_STEP * 1.55 / Math.max(260, canvas.clientWidth || innerWidth);
        st.yaw += dx * k; st.target = st.yaw;
        gesture.vel = gesture.vel * .55 + dx * k / dt * .45;
        st.lookTarget = hubClamp(st.lookTarget + dy * .009, -1.1, 1.7);
        draw();
      }
      gesture.x = e.clientX; gesture.y = e.clientY; gesture.t = now;
    });
    const end = e => {
      if (!pointers.delete(e.pointerId) || !gesture || pointers.size) return;
      const g = gesture, now = e.timeStamp || performance.now(); gesture = null; st.dragging = false; st.lookTarget = 0;
      if (e.type === 'pointerup' && !g.multi && !g.moved && now - g.t0 < 500) tap(e.clientX, e.clientY);
      else if (!st.intro) {
        const velocity = g.multi || now - g.t > 80 ? 0 : hubClamp(g.vel, -7, 7); // a finger that rested before lifting has no fling
        focus(indexFor(st.yaw + velocity * .26), velocity);
      }
      draw();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', e => setTimeout(() => end(e), 32)); // fallback only; pointerup normally lands first
    canvas.addEventListener('wheel', e => {
      if (st.intro) return; e.preventDefault();
      st.distTarget = hubClamp(st.distTarget * Math.exp(e.deltaY * .0012), HUB_CAM.minDist, HUB_CAM.maxDist); draw();
    }, {passive: false});

    function update(dt) {
      dt = hubClamp(dt || 0, 0, .1); // real-time down to 10 fps; the spring sub-steps keep it stable
      if (!reduced) hubTime.value += dt;
      let yaw, dist, height, lookY;
      if (st.intro) {
        // Establishing shot: start high outside the ring, sweep round and descend
        // inside it while the floor ring lights, the portals ignite one by one and
        // the Guardian stage powers up.
        st.introT += dt;
        const p = Math.min(1, st.introT / HUB_INTRO_SECONDS);
        const e1 = hubEase(Math.min(1, p * 1.15)), e2 = hubEase(hubClamp((p - .16) / .84, 0, 1));
        yaw = 1.3 * (1 - hubEaseOut(p));
        dist = 23 + (HUB_CAM.dist - 23) * e1; height = 13 + (HUB_CAM.height - 13) * e2; lookY = 1.4 + (HUB_CAM.lookY - 1.4) * e2;
        hubPortals.forEach((portal, k) => {
          const before = portal.ignite;
          portal.ignite = hubEaseOut(hubClamp((st.introT - (.5 + k * .17)) / .75, 0, 1));
          if (before === 0 && portal.ignite > 0) portal.flash = Math.max(portal.flash, .9);
        });
        st.power = hubClamp((st.introT - .9) / 1.3, 0, 1);
        if (p >= 1) {
          st.intro = false; st.yaw = st.target = 0; st.vel = 0; st.power = 1;
          hubPortals.forEach(portal => { portal.ignite = 1; });
          ui.show(); ui.announce(0);
        }
      }
      if (!st.intro) {
        if (!st.dragging) {
          if (reduced) { st.yaw = st.target; st.vel = 0; }
          else {
            // Lightly under-damped spring: keeps the fling velocity, settles in ~0.6 s.
            const steps = Math.max(1, Math.ceil(dt / .016)), h = dt / steps;
            for (let s = 0; s < steps; s++) { st.vel += (-34 * (st.yaw - st.target) - 10.5 * st.vel) * h; st.yaw += st.vel * h; }
            if (Math.abs(st.yaw - st.target) < 1e-4 && Math.abs(st.vel) < 1e-3) { st.yaw = st.target; st.vel = 0; }
          }
        }
        st.dist += (st.distTarget - st.dist) * (reduced ? 1 : 1 - Math.exp(-9 * dt));
        st.look += (st.lookTarget - st.look) * (reduced ? 1 : 1 - Math.exp(-6 * dt));
        st.push = Math.min(1, st.push + dt / .85);
        yaw = st.yaw; dist = st.dist - (reduced ? 0 : Math.sin(Math.PI * st.push) * .9);
        height = HUB_CAM.height + st.look * .22; lookY = HUB_CAM.lookY + st.look;
        const live = indexFor(yaw);
        if (live !== st.live) {
          if (st.live < 0 || st.dragging) ui.set(st.dragging ? live : st.focus);
          st.live = live;
        }
        // The Guardian's head follows the portal you drag, or the one sliding into focus.
        trackPortal(st.dragging ? live : st.focus);
      }
      camera.position.set(Math.sin(yaw) * dist, height, Math.cos(yaw) * dist);
      if (st.chase?.w > 0) { // B277 dive chase: blend from the orbit pose to behind-and-beside the Guardian
        // swing round the aim point (direction and distance blended apart) so the camera never cuts through him
        const w = st.chase.w, look = chaseLook.set(0, lookY, 0).lerp(st.chase.look, w);
        const from = chaseFrom.subVectors(camera.position, look), to = chaseTo.subVectors(st.chase.pos, st.chase.look);
        const reach = T.MathUtils.lerp(from.length(), to.length(), w);
        from.normalize().lerp(to.normalize(), w); if (from.lengthSq() < 1e-6) from.set(0, .4, 1);
        camera.position.copy(look).addScaledVector(from.normalize(), reach); camera.lookAt(look);
      } else camera.lookAt(0, lookY, 0);
      if (window.STAAR_FLIGHT_QA === true && window.STAAR_FLIGHT_CAM) { camera.position.set(...window.STAAR_FLIGHT_CAM.pos); camera.lookAt(...window.STAAR_FLIGHT_CAM.look); }
      const time = hubTime.value, ease = rate => reduced ? 1 : 1 - Math.exp(-rate * dt);
      const ringPower = st.intro ? hubClamp((st.introT - .15) / .9, 0, 1) : 1;
      const haloPower = st.intro ? hubClamp((st.introT - 2.3) / .8, 0, 1) : 1;
      rings.floor.glowMat.uniforms.uGain.value = ringPower; rings.floor.core.material.opacity = ringPower;
      rings.halo.glowMat.uniforms.uGain.value = haloPower; rings.halo.core.material.opacity = haloPower;
      const stage = hubStage;
      if (!st.diving && !st.chase) stage.mount.rotation.y += hubWrap(yaw - stage.mount.rotation.y) * ease(5); // the Guardian turns to face you (held still while he dives: his path is in its frame)
      const beamGrow = Math.max(.001, hubEaseOut(st.power));
      stage.beam.scale.y = beamGrow; stage.beam.position.y = HUB_STAGE_TOP + 7.5 * beamGrow;
      const occupied = stage.guardian ? .22 : 1; // a dimmer beam once the Guardian stands in it
      stage.beamMat.uniforms.uPower.value = (st.power * (.85 + (reduced ? 0 : .15 * Math.sin(time * 2.1))) + st.pulse * .8) * occupied;
      stage.motes.material.uniforms.uPower.value = st.power;
      stage.light.intensity = (stage.guardian ? 2.2 : 26) * st.power + st.pulse * (stage.guardian ? 1.5 : 30);
      st.pulse *= reduced ? 0 : Math.exp(-dt * 3);
      for (const portal of hubPortals) {
        const target = st.intro ? 0 : 1 - hubSmooth(0, HUB_STEP * .9, Math.abs(hubWrap(yaw - portal.yaw)));
        portal.focus += (target - portal.focus) * ease(10);
        portal.flash *= reduced ? 0 : Math.exp(-dt * 3.4);
        const ig = portal.ignite, f = portal.focus;
        portal.lifted.position.y = portal.lift + (reduced ? 0 : Math.sin(time * .9 + portal.phase) * .07);
        portal.lifted.scale.setScalar(1 + .05 * f + .03 * portal.flash);
        portal.apply(ig, f, portal.flash);
        portal.pedRingMat.color.copy(portal.accent).multiplyScalar(.25 + ig * (.35 + .9 * f));
        portal.columnMat.uniforms.uPower.value = ig * (.3 + .8 * f) + portal.flash;
        floorRef.portalPos[portal.index].z = ig * (.25 + .75 * f) + portal.flash;
      }
    }
    function busy() {
      if (st.intro || st.dragging || st.diving || st.chase || st.yaw !== st.target || st.push < 1 || st.pulse > .005) return true;
      if (Math.abs(st.dist - st.distTarget) > 1e-3 || Math.abs(st.look - st.lookTarget) > 1e-3) return true;
      return hubPortals.some(portal => portal.flash > .01 ||
        Math.abs(portal.focus - (1 - hubSmooth(0, HUB_STEP * .9, Math.abs(hubWrap(st.yaw - portal.yaw))))) > .002);
    }
    if (!st.intro) { ui.show(); ui.announce(0); }
    return {update, busy, focus, step, enterFocused, reset: () => focus(0),
      setChase: c => { st.chase = c ? hubChase(c) : null; }}; // QA scrub: the dive chase pose for a frame
  }

  // Subtle bloom: chrome highlights, glowing seams and halos bleed soft light the way
  // the concept renders do. Phone-sized drawing buffers only (an iPad-sized HDR
  // multisample buffer costs too much memory); it needs renderable half-float colour
  // and is dropped if the device can't keep up. Without it the hub still glows
  // through its additive halos.
  const HUB_BLOOM = {strength: .5, radius: .62, threshold: .8, maxPixels: 2.1e6};
  function createHubBloom() {
    const ratio = renderer.getPixelRatio();
    if (viewWidth * viewHeight * ratio * ratio > HUB_BLOOM.maxPixels) return null;
    if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return null;
    let composer = null;
    try {
      // One 4x multisampled HDR buffer: the output pass never swaps, so the composer's
      // second buffer is never allocated.
      composer = new EffectComposer(renderer, new T.WebGLRenderTarget(viewWidth, viewHeight, {type: T.HalfFloatType, samples: 4}));
      composer.setPixelRatio(ratio);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new T.Vector2(viewWidth, viewHeight), HUB_BLOOM.strength, HUB_BLOOM.radius, HUB_BLOOM.threshold));
      const output = new OutputPass(); output.needsSwap = false; composer.addPass(output);
      renderer.setRenderTarget(composer.readBuffer);
      const gl = renderer.getContext(), complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      renderer.setRenderTarget(null);
      if (!complete) throw new Error('bloom buffer incomplete');
    } catch {
      renderer.setRenderTarget(null);
      composer?.passes.forEach(pass => pass.dispose?.()); composer?.dispose();
      return null;
    }
    document.documentElement.dataset.hubBloom = 'on';
    return {
      render: delta => composer.render(delta),
      resize() {
        const next = renderer.getPixelRatio();
        if (viewWidth * viewHeight * next * next > HUB_BLOOM.maxPixels) return false;
        composer.setPixelRatio(next); composer.setSize(viewWidth, viewHeight); return true;
      },
      dispose() { composer.passes.forEach(pass => pass.dispose?.()); composer.dispose(); document.documentElement.dataset.hubBloom = 'off'; },
    };
  }
  function hubDropBloom() { hubBloom?.dispose(); hubBloom = null; }

  let hubPerfFrames = 0, hubSlowFrames = 0;
  function hubAdaptiveResolution(delta) {
    // Older iPhones: if over half the recent frames miss ~36 fps, step the pixel
    // ratio down (2 → 1.75 → 1.5 → 1.25) instead of dropping frames; still slow at
    // 1.25, drop the bloom.
    if (!delta || document.hidden) return;
    hubPerfFrames++; if (delta > .028) hubSlowFrames++;
    if (hubPerfFrames < 90) return;
    const ratio = renderer.getPixelRatio();
    if (hubSlowFrames > 45 && ratio > 1.26) { renderer.setPixelRatio(Math.max(1.25, ratio - .25)); applyViewport(true); }
    else if (hubSlowFrames > 45 && hubBloom) hubDropBloom();
    hubPerfFrames = hubSlowFrames = 0;
  }
  function applyViewport(force = false) {
    const [w, h] = viewportSize();
    if (!force && w === viewWidth && h === viewHeight) return;
    viewWidth = w; viewHeight = h;
    if (exactWalk) { renderer.setPixelRatio(exactRoomPixelRatio(w, h)); exactWalk.lens(w, h); }
    else { camera.aspect = w / h; camera.updateProjectionMatrix(); }
    renderer.setSize(w, h, false);
    if (hubBloom && !hubBloom.resize()) hubDropBloom();
    if (immersiveHub) hubFrame();
    if (hubLoopReady) requestDraw();
  }
  function home() {shell();for(const r of[1.8,2.05,2.3])ring(0,2.6,-5,r,.12);ring(0,2.6,-4.85,2.05,.03,amber);sofa(-3,1,.2);sofa(2.2,-1.8,-.4);cylinder(-.6,.55,1.7,1.35,.15,black);cylinder(-.6,.28,1.7,.32,.5,gold);sphere(3.8,1.8,1,.5,blue);ring(3.8,1.8,1,.8,.025,blue);panel('Smart controls','connections',-4,2.7,-2);panel('Rooms & routines','conversation:0',3.8,2.7,-3);panel('Daily check-in','checkins',0,.9,4,amber);}
  // B257 STAAR Work, rebuilt after the locked artwork's composition (bright daytime Toronto command centre, central
  // Earth console, no executive chair): marble floor, chrome ceiling rings with the gold star, holographic globe,
  // glass wall over the lake with the skyline and CN Tower, four area cards, six tool tiles and the Connect My
  // Workplace bar. Every card and tile is a control that opens the matching STAAR Work tool.
  // Procedural in-app room: it follows the artwork's layout, it is not the reconstruction file and not a match.
  function work() {
    const glass=(color,opacity,emissive='#000000',intensity=0)=>new T.MeshStandardMaterial({color,transparent:true,opacity,metalness:.2,roughness:.08,emissive,emissiveIntensity:intensity,depthWrite:false});
    const backdrop=m=>{m.userData.staarBackdrop=true;m.material.fog=false;return m;};
    const portrait=innerWidth<innerHeight*.9;
    // sky, clouds, lake, far shore, CN Tower
    const skyGeo=new T.SphereGeometry(150,32,16),skyCol=[],sp=skyGeo.getAttribute('position'),top=new T.Color('#4f9be8'),low=new T.Color('#e4f2ff'),mix=new T.Color();
    for(let i=0;i<sp.count;i++){mix.copy(low).lerp(top,Math.min(1,Math.max(0,sp.getY(i)/150)*1.6));skyCol.push(mix.r,mix.g,mix.b);}
    skyGeo.setAttribute('color',new T.Float32BufferAttribute(skyCol,3));
    backdrop(mesh(skyGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide}),0,0,0));
    const cloud=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.9});
    for(let i=0;i<9;i++){const c=backdrop(mesh(new T.SphereGeometry(6+i%3*2,12,8),cloud,-70+i*17+(i%2)*6,17+(i*7)%11,-96-(i%3)*8));c.scale.set(2.4,.5,1);}
    backdrop(box(0,-.7,-66,300,.1,96,material('#2f7fc6',.6,.1)));
    const towerMats=[material('#9fb8d2',.55,.22),material('#c3d3e2',.45,.3),material('#7f9cbd',.6,.2),material('#dfe8f0',.3,.4)];
    for(let i=0;i<54;i++){const x=(i-27)*2.9+Math.sin(i*5.1)*.6;if(Math.abs(x-15)<2.4)continue;const h=2.2+((i*37)%17)*.4+(i%6===0?3.4:0),z=-62+Math.sin(i*3.3)*3,w=1.5+(i%3)*.4;
      backdrop(box(x,h/2-.6,z,w,h,1.4,towerMats[i%4]));if(i%4===1)backdrop(box(x,h-.2,z,w*.5,.9,.7,towerMats[(i+1)%4]));}
    const concrete=material('#a9b6c6',.15,.55);
    backdrop(mesh(new T.CylinderGeometry(.34,1.25,23,16),concrete,15,10.9,-60));
    backdrop(mesh(new T.CylinderGeometry(2.1,1.45,.85,24),concrete,15,16,-60));backdrop(mesh(new T.CylinderGeometry(1.75,2.1,.7,24),material('#6f86a3',.5,.25),15,16.8,-60));
    backdrop(mesh(new T.CylinderGeometry(.6,.72,3.1,12),concrete,15,18.7,-60));backdrop(mesh(new T.CylinderGeometry(.72,.72,.6,16),concrete,15,20.4,-60));
    backdrop(mesh(new T.CylinderGeometry(.06,.2,9.6,8),concrete,15,25.4,-60));
    // marble floor with gold inlay
    const marbleMap=(()=>{const c=document.createElement('canvas');c.width=c.height=512;const k=c.getContext('2d');k.fillStyle='#f4f6f9';k.fillRect(0,0,512,512);
      for(let i=0;i<46;i++){k.strokeStyle='rgba('+(150+i%3*20)+','+(160+i%4*14)+','+(178+i%5*10)+','+(.10+(i%5)*.035)+')';k.lineWidth=.6+(i%4)*.7;k.beginPath();let px=(i*97)%512,py=(i*211)%512;k.moveTo(px,py);
        for(let n=0;n<7;n++){px+=Math.sin(i*1.7+n*1.3)*60+22;py+=Math.cos(i*2.3+n*.9)*46+12;k.lineTo(px,py);}k.stroke();}
      const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;m.wrapS=m.wrapT=T.RepeatWrapping;m.repeat.set(3,3);return m;})();
    cylinder(0,-.25,0,13,.45,new T.MeshStandardMaterial({color:'#e6ecf4',map:marbleMap,metalness:.35,roughness:.1,envMapIntensity:1.3}));
    for(const r of[4.9,8.6])ring(0,.012,-1,r,.03,gold,true);ring(0,.02,0,12.9,.05,chrome,true);
    // glass wall, chrome ceiling with light rings and the gold star
    for(let i=-3;i<=3;i++){cylinder(i*3.6,3.9,-8,.1,7.8);box(i*3.6,3.9,-8,.03,7.8,.24,gold);if(i<3)box(i*3.6+1.8,3.9,-8,3.5,7.8,.03,glass('#cfe9ff',.08));}
    cylinder(0,8.25,-1,7.4,.18,chrome);
    for(const r of[5.5,6.1,6.7]){ring(0,7.75,-1,r,.11,chrome,true);ring(0,7.62,-1,r-.16,.03,amber,true);}
    const lightRing=material('#ffffff',0,.3,'#d5ebff',2.2);for(const r of[2.1,3.3,4.4])ring(0,7.95,-1,r,.07,lightRing,true);
    const star=(x,y,z,R,tilt=0)=>{const s=new T.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?R*.42:R;if(i)s.lineTo(Math.cos(a)*r,Math.sin(a)*r);else s.moveTo(Math.cos(a)*r,Math.sin(a)*r);}s.closePath();
      const m=mesh(new T.ExtrudeGeometry(s,{depth:R*.14,bevelEnabled:true,bevelSize:R*.03,bevelThickness:R*.03,bevelSegments:2}),gold,x,y,z);m.rotation.x=tilt;return m;};
    star(0,6.55,-.4,1.2);star(0,.62,3.15,.62,-.5);
    // central Earth console: chrome bowl, dark glass top, screens, holographic city, light column, globe with orbits
    mesh(new T.CylinderGeometry(4.3,3.2,.95,64),chrome,0,.47,-1);
    cylinder(0,1,-1,4.3,.12,material('#0b1626',.8,.12));ring(0,1.07,-1,4.25,.05,blue,true);ring(0,1.07,-1,2.45,.03,blue,true);
    const screen=glass('#7fd0ff',.75,'#2aa8ff',1.4);
    for(let i=0;i<14;i++){const a=-1.92+i*(3.84/13);box(Math.sin(a)*3.45,1.09,-1+Math.cos(a)*3.45,.9,.03,.5,screen).rotation.y=a;}
    const city=glass('#9bdcff',.6,'#33a9ff',1.8);
    for(let i=0;i<38;i++){const a=i*2.39996,r=.35+(i%7)*.28,h=.14+((i*13)%9)*.07;box(Math.cos(a)*r,1.07+h/2,-1+Math.sin(a)*r,.16,h,.16,city);}
    mesh(new T.CylinderGeometry(.75,2.1,1.5,32,1,true),glass('#8fd4ff',.16,'#49b8ff',1.3),0,1.85,-1);
    const earth=globe(0,4.25,-1,2.05);
    earth.children[0].material=new T.MeshStandardMaterial({color:'#0a3a86',emissive:'#0a3fa8',emissiveIntensity:.5,metalness:.45,roughness:.22});
    const orbit=glass('#bfe6ff',.55,'#5cc2ff',1.6),halo=new T.Group();halo.position.set(0,4.25,-1);scene.add(halo);
    ring(0,0,0,2.75,.022,orbit,true,halo).rotation.z=.32;ring(0,0,0,3.05,.016,orbit,true,halo).rotation.z=-.22;ring(0,-1.55,0,2.3,.03,orbit,true,halo);
    animated.push(t=>{if(!reduced)halo.rotation.y=-t*.11;});
    const glow=new T.PointLight('#8fd0ff',reduced?18:26,16,2);glow.position.set(0,2.6,1.2);scene.add(glow);
    // cards and tiles: dark glass with the artwork's exact names; each one is a control
    const tile=(title,sub,action,x,y,z,w,h,tiltX=0,rotY=0)=>{
      const g=new T.Group();g.position.set(x,y,z);g.rotation.set(tiltX,rotY,0);scene.add(g);
      const c=document.createElement('canvas');c.width=512;c.height=Math.round(512*h/w);const k=c.getContext('2d');
      const fill=k.createLinearGradient(0,0,0,c.height);fill.addColorStop(0,'rgba(24,48,84,.93)');fill.addColorStop(1,'rgba(8,18,36,.95)');
      k.fillStyle=fill;k.beginPath();if(k.roundRect)k.roundRect(6,6,c.width-12,c.height-12,34);else k.rect(6,6,c.width-12,c.height-12);k.fill();k.lineWidth=5;k.strokeStyle='rgba(135,208,255,.95)';k.stroke();
      k.fillStyle='#f2c46b';k.fillRect(c.width*.36,24,c.width*.28,7);k.textAlign='center';k.textBaseline='middle';
      const words=title.split('\n'),size=Math.min(66,c.height*.24);k.fillStyle='#f4f7fb';k.font='600 '+size+'px system-ui,sans-serif';
      words.forEach((t,i)=>k.fillText(t,c.width/2,c.height*(sub?.42:.54)+(i-(words.length-1)/2)*size*1.08,c.width-40));
      if(sub){k.fillStyle='#f2c46b';k.font='500 '+Math.min(30,c.height*.11)+'px system-ui,sans-serif';k.fillText(sub,c.width/2,c.height*.83,c.width-36);}
      const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      mesh(new T.BoxGeometry(w,h,.06),glass('#1b3f6e',.5,'#1b6fd0',.35),0,0,-.04,g);
      mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,toneMapped:false}),0,0,0,g);
      if(!readOnly){g.userData={label:title.replace('\n',' '),action};clickable.push(g);}
      return g;};
    const cards=[['My\nEmployment','Job · Shifts · HR · Benefits','tool:employer'],['My\nBusinesses','Ventures · Operations · Sales','tool:finance'],
      ['My\nCareer','Training · Certifications','tool:documents'],['My\nTeams','Staff · Projects · Missions','tool:projects']];
    // Phone (portrait): two columns of five controls flank the globe, the floor in front of the console stays clear for
    // the Guardian, and the Connect My Workplace five are in the control bar. Landscape follows the artwork's rows.
    const column=(i,row)=>({x:(i?1:-1)*2.45,y:[5.25,4.3,3.35,2.4,1.45][row],rot:(i?-1:1)*.18});
    cards.forEach(([t,s,a],i)=>{if(portrait){const c=column(i%2,i<2?0:1);tile(t,s,a,c.x,c.y,2,1.15,.86,0,c.rot);}
      else tile(t,s,a,(i-1.5)*3.05,2.9,i===0||i===3?1.7:2.2,2.75,1.95,0,(1.5-i)*.12);});
    const tools=[['Schedule\n& Shifts','tool:schedule'],['Projects\n& Tasks','tool:projects'],['Calendar\n& Meetings','tool:calendar'],
      ['Financial\nCommand','tool:finance','(CAD)'],['Documents\n& Files','tool:documents'],['AI\nWorkforce','tool:workforce','Guardian + Agents']];
    tools.forEach(([t,a,s],i)=>{if(portrait){const c=column(i<3?0:1,2+i%3);tile(t,s,a,c.x,c.y,2,1.15,.86,0,c.rot);}
      else tile(t,s,a,(i-2.5)*2.5,1.05,5.1,2.3,1.45,-.3);});
    const connect=[['Microsoft 365\n/ Outlook','tool:calendar'],['Google\nWorkspace','tool:calendar'],['Employer / HR\nSystem','tool:employer'],['Import\nWork Info','tool:import'],['Set Up\nManually','tool:setup']];
    connect.forEach(([t,a],i)=>{if(portrait){if(!readOnly){const g=new T.Group();g.userData={label:t.replace('\n',' '),action:a,barOnly:true};clickable.push(g);}}
      else tile(t,'',a,(i-2)*2.35,.42,7.15,2.15,.82,-.62);});
    // furniture and holograms: no executive chair
    sofa(8.6,1.4,-.95);for(const x of[-10.6,10.6]){tree(x,-5);tree(x*.98,3.4,green,0,.8);}tree(-6.2,-6.7,green,0,.62);tree(6.2,-6.7,green,0,.62);
    const holo=glass('#7fd0ff',.5,'#2f9dff',1.5),bust=new T.Group();bust.position.set(8.4,0,-4.6);scene.add(bust);
    mesh(new T.CylinderGeometry(1.25,1.25,4.4,32,1,true),glass('#cfe9ff',.1),0,2.4,0,bust);cylinder(0,.12,0,1.35,.24,chrome,bust);cylinder(0,4.66,0,1.35,.14,chrome,bust);
    sphere(0,3.2,0,.62,holo,bust).scale.set(.84,1,.9);cylinder(0,2.5,0,.2,.4,holo,bust);sphere(0,1.95,0,.8,holo,bust).scale.set(1.5,.55,.8);
    const map=new T.Group();map.position.set(-7.4,3.1,-3.6);map.rotation.y=.55;scene.add(map);
    box(0,0,0,4,2.4,.05,glass('#1b3f6e',.35,'#1b6fd0',.5),map);
    for(let i=0;i<70;i++){const u=(i*.618)%1,v=(i*.383)%1;if(Math.sin(u*9)+Math.cos(v*7+u*3)<.1)continue;sphere((u-.5)*3.5,(v-.5)*1.9,.05,.045,holo,map);}
    for(const [a,b] of[[-1.2,.4],[.3,-.3],[1.1,.5]])ring(a,b,.04,.28,.012,orbit,false,map);
  }
  function dreams() {
    stars();skyline();plinth(0,1,4,violet);island(0,1.5,-3,3,green);
    tree(-1.4,-3,green,1.6,.8);
    for(let i=0;i<6;i++){const a=i*Math.PI/3,x=Math.cos(a)*8,z=Math.sin(a)*7-3,y=2+i%2;
      island(x,y,z,1.6,green);diamond(x,y+1.4,z,.4);
      line([[0,1.6,-3],[x/2,2+i%2/2,(z-3)/2],[x,y+.2,z]],violet,.065);
    }
    arch(0,-4,1.6,violet);
    panel('Film & animation','conversation:0',-3.5,1.3,3.5,violet);
    panel('Creative library','conversation:1',3.5,1.3,3.5,violet);
    panel('Connect creative tools','connections',0,.8,5.2,amber,4);
  }
  function staarverse() {
    // STARVERSE is its own cinematic gaming preview, not a palette swap of Dreams.
    stars();skyline();plinth(0,-1,5.5,blue);
    const gate=new T.Group();gate.position.set(0,3.8,-6.8);scene.add(gate);
    for(const r of[2.25,2.65,3.05]){const halo=ring(0,0,0,r,.08,r===2.65?amber:blue,false,gate);
      animated.push(t=>{if(!reduced)halo.rotation.y=t*(r===2.65?-.14:.12);});
    }
    const core=mesh(new T.IcosahedronGeometry(1.3,2),violet,0,0,0,gate);
    animated.push(t=>{if(!reduced){core.rotation.y=t*.17;core.rotation.x=.2+Math.sin(t*.3)*.1;}});
    for(let i=0;i<6;i++){const a=i*Math.PI/3,x=Math.cos(a)*10,z=-5+Math.sin(a)*6;
      const y=1.6+(i%3)*.7,accent=[blue,violet,amber][i%3];
      const rock=mesh(new T.DodecahedronGeometry(2,0),black,x,y-.9,z);rock.scale.set(1.2,.58,1.1);
      cylinder(x,y,z,2.25,.18,accent);ring(x,y+.15,z,2.2,.05,gold,true);
      diamond(x,y+1.8,z,.55);
      for(let step=0;step<9;step++){const v=step/8;
        const px=x*v,pz=-5+(z+5)*v;
        box(px,1.05+(y-1.05)*v,pz,.22,.055,.18,accent).rotation.y=a;
      }
      line([[0,1.2,-5],[x*.55,1.5+(y-1.5)*.5,-5+(z+5)*.55],[x,y+.1,z]],accent,.04);
    }
    for(let i=0;i<12;i++){const a=i*Math.PI*2/12,r=3.2;
      sphere(Math.cos(a)*r,1.5,-6.8+Math.sin(a)*r,.09,i%2?amber:blue);
    }
    // "Milo" names a library entrance only; no unapproved Milo character is generated.
    text('STARVERSE · GAME GATEWAY',0,8,-9,11);
    panel('Milo · games library','conversation:0',-4,1.5,3.2,blue,4.6);
    panel('World creation lab','conversation:1',4,1.5,3.2,violet,4.6);
    panel('Connect gaming tools','connections',0,.7,5.7,amber,4.8);
    text('GAME WORLDS IN DEVELOPMENT',0,6.7,-8,8);
    camera.position.set(0,7.4,19);controls.target.set(0,3,-4);
  }
  function health() {floor(14,white);skyline(true);for(const side of[-1,1])for(let i=0;i<4;i++){const x=side*7.5,z=4-i*4;box(x,3,z,3.5,6,3,white);box(x-side*1.8,2.4,z,.06,3.3,2.4,blue);box(x-side*1.84,4.6,z,.08,.4,2.9);tree(side*4.9,z,green,0,.65);}for(let i=-4;i<=4;i++)box(i*.8,.01,1,.4,.025,4);arch(0,-8,2.5,blue);text('STAAR HEALTH',0,5.3,-8,7);box(-.6,3,-7.9,1.6,.4,.2,blue);box(-.6,3,-7.85,.4,1.6,.2,blue);panel('Appointments & care','conversation:2',-3,1.5,3.8);panel('Health resources','connections',3,1.5,3.8);}
  function love() {shell();stars();cylinder(0,.02,0,4.8,.06,ruby);sofa(-3,-.5,.4,ruby);sofa(3,-.5,-.4,ruby);box(0,1.1,-6,4.5,2.2,.7,black);box(0,.8,-5.6,3.5,1,.08,amber);for(let i=0;i<18;i++){const flame=mesh(new T.ConeGeometry(.08,.5+i%4*.1,6),amber,-1.6+i*.19,.8,-5.5);animated.push(t=>{flame.scale.y=reduced?1:.8+Math.sin(t*4+i)*.25;});}const heart=new T.Shape();heart.moveTo(0,.3);heart.bezierCurveTo(-1.5,1.7,-2,-.1,0,-1.2);heart.bezierCurveTo(2,-.1,1.5,1.7,0,.3);mesh(new T.ExtrudeGeometry(heart,{depth:.15,bevelEnabled:true,bevelSize:.08,bevelThickness:.08,bevelSegments:3,steps:1}),ruby,0,3.9,-5.6);for(const x of[-6,6]){box(x,1.3,-3,1.4,2.6,.6,gold);for(let i=0;i<5;i++)cylinder(x-.45+i*.23,2.8,-3,.07,.45,amber);}panel('Connection & conversation','conversation:0',-2.5,1.4,3,amber,4);panel('Community & support','connections',2.5,1.4,3,violet,4);}
  function singlesLounge() {
    shell(); stars();
    // Obsidian lounge, ultraviolet cabaret stage and circular fire pit.
    const leather=material('#100c18',.25,.24), purple=material('#b549ff',.5,.2,'#7b00ff',3);
    sofa(-5,2,.4,leather);sofa(5,2,-.4,leather);
    plinth(0,-5,3.5,purple);arch(0,-5.5,3,purple);
    for(const r of[3.5,4,4.5]) {ring(0,7,-5,r,.13,chrome,true);ring(0,6.84,-5,r-.15,.035,purple,true);}
    for(let i=0;i<44;i++){const a=i*Math.PI*2/44,x=Math.sin(a)*3,z=-5+Math.cos(a)*3;line([[x,6.7,z],[x,4.8-i%5*.13,z]],i%3?purple:gold,.018);}
    cylinder(0,.55,2,1.9,1.1,gold);cylinder(0,1.12,2,1.65,.08,black);ring(0,1.2,2,1.65,.04,amber,true);
    for(let i=0;i<24;i++){const a=i*2.39996,r=.4+i%4*.22,m=mesh(new T.ConeGeometry(.1,.4+i%5*.12,6),amber,Math.cos(a)*r,1.4,2+Math.sin(a)*r);animated.push(t=>{if(!reduced)m.scale.y=.8+Math.sin(t*3+i)*.2;});}
    // Mirrored bar, bottle shelves and stools are independent mesh objects.
    box(-7,1.3,-4,5,2.6,1.2,black);box(-7,2.65,-4,5.3,.15,1.5,gold);
    for(let y=3.2;y<6;y+=1.05){box(-8,y,-7,4,.1,.65,chrome);for(let i=0;i<10;i++){const x=-9.7+i*.38;cylinder(x,y+.28,-7,.11,.5,i%2?gold:purple);cylinder(x,y+.6,-7,.04,.2,chrome);}}
    for(let i=0;i<4;i++){const x=-8.8+i*1.3;cylinder(x,.8,-2.5,.07,1.6,chrome);cylinder(x,1.6,-2.5,.43,.16,leather);ring(x,.5,-2.5,.3,.035,gold,true);}
    panel('Dating & connections','conversation:0',5,4,-4,purple,4.8);
    panel('Nightlife & solo experiences','connections',5,2.9,-3.8,purple,4.8);
    panel('Advice & real talk','conversation:1',5,1.8,-3.6,purple,4.8);
    text('STAAR LOVE · SINGLES',0,5.7,-8,8);
    camera.position.set(0,5.5,18);controls.target.set(0,2.8,-3);
  }
  function village() {floor(15);skyline();stars();cylinder(0,.8,-4,4.4,1.6).scale.z=.65;ring(0,1.65,-4,4.3,.06,violet,true).scale.y=.65;text('SCOTIABANK ARENA DISTRICT',0,2.6,-3,8);for(let i=0;i<4;i++){const x=(i-1.5)*4;plinth(x,3,1.35);diamond(x,1.2,3,.28);}['Toronto','Brampton','Mississauga','Scarborough'].forEach((n,i)=>panel(n,'connections',(i-1.5)*3.7,2.3,2.5,violet,3.2));for(const x of[-5.5,0,5.5])line([[x,.05,4],[x+1,.05,0],[x,.05,-7]],blue,.035);panel('Events, transit & community','connections',0,.8,6,amber,6);}
  function closet() {shell(true);cylinder(0,.06,0,4.5,.13,white);for(const side of[-1,1]){const x=side*6.5;box(x,2,-2,.09,4,.09);box(x,2,3,.09,4,.09);box(x,4,.5,.09,.09,5.1);for(let i=0;i<7;i++){const z=-1.6+i*.65;line([[x,3.95,z],[x-.45,3.6,z],[x+.45,3.6,z],[x,3.95,z]],gold);box(x,2.6,z,1,1.8,.1,i%3===0?black:white);diamond(x,3.05,z+.07,.07);}}box(0,2.6,-6,4,5,.25);box(0,2.6,-5.84,3.75,4.75,.04,black);text('RISING STAARFORM',0,5.7,-6,7);for(let i=0;i<26;i++){const a=i*Math.PI*2/26,m=sphere(Math.sin(a)*4.5,.16,Math.cos(a)*4.5,.3,white);m.scale.set(1.5,.25,1);animated.push(t=>{if(!reduced)m.position.y=.16+Math.sin(t*.7+i)*.014;});}panel('My wardrobe','conversation:1',-2.5,1.4,4,amber);panel('RSF & shopping tools','connections',2.5,1.4,4,amber);}
  // B259: a room as its locked artwork. The artwork is projected from the room's home viewpoint onto a 3D shell (floor,
  // walls, ceiling and upright mattes for the things that stand in the picture), so the home view IS the artwork and it
  // stays the artwork while you look around from that spot. Surfaces the artwork's camera cannot see fall back to plain
  // materials. Every room gets a created floor and solids, so it is walkable with collision and the Guardian stands in
  // it at physical scale. The nine public room masters are pinned by SHA-256; the private DIGGITSTAAR studio master is
  // never bundled and only exists when a private build or a local QA page supplies it.
  const ROOM_ART_SHA={home:'6cd418978bc9b220f5d6dba45570346547577065afb74e7368ee70201258063a',creativity:'01d52c7eb5e39b453edd1bdca83204c60bd08216b55d5d105003b65e30592910',
    wellbeing:'98c4458da7915e88697eb84d30fb2300b2fa1f13bfd365a912e22fa3a8757a43',relationships:'0cda735785380b7b22d453ee08cff023cfb9c317c83fbece4e2bb3db0e33b9ae',
    'relationships-singles':'ae99eb05a5a460767a156d3966b67b6deb1bcfc9979cafe73f181442623080b7',events:'ad103af417909fa572c9bcec55a5ec25105e9fb881eda1c44cdf8b64af624e50',
    style:'24a48643cffdcf7774e2baa27885524836c9ff7ee99a805a9f7f8d13f9a02db2',staarverse:'13a6568f6beada989103c0275fc1f3dbda42d86992d28907fb6825294eb60756',
    staarsonic:'4b5ad3f5b6256f79651a13d27446521f0c4bf33eb409d7318271c90fe95536db',work:'b11c3217b0e699bb2acd59e50e9ccdd714341c3f8c2e9345235318fdc83410be',diggitstaar:'d40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503'}; // DIGGITSTAAR: owner-approved 2 Dec 2026 studio JPEG, 800,886 bytes
  // B260: the scene hashes the picture bytes it is about to show (SHA-256, FIPS 180-4) and reads their size from the
  // file header. Nothing is taken on trust from whoever handed the picture over.
  function sha256Hex(bytes){
    const K=[],h=[],frac=x=>((x-Math.floor(x))*4294967296)>>>0;
    for(let n=2,i=0;i<64;n++){let prime=true;for(let d=2;d*d<=n;d++)if(n%d===0){prime=false;break;}if(!prime)continue;if(i<8)h.push(frac(Math.sqrt(n)));K.push(frac(Math.cbrt(n)));i++;}
    const len=bytes.length,total=((len+9+63)>>>6)<<6,m=new Uint8Array(total);m.set(bytes);m[len]=0x80;
    const dv=new DataView(m.buffer);dv.setUint32(total-8,Math.floor(len/536870912));dv.setUint32(total-4,(len*8)>>>0);
    const w=new Uint32Array(64);
    for(let o=0;o<total;o+=64){
      for(let i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);
      for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+((x>>>7|x<<25)^(x>>>18|x<<14)^(x>>>3))+w[i-7]+((y>>>17|y<<15)^(y>>>19|y<<13)^(y>>>10)))>>>0;}
      let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],q=h[7];
      for(let i=0;i<64;i++){
        const t1=(q+((e>>>6|e<<26)^(e>>>11|e<<21)^(e>>>25|e<<7))+((e&f)^(~e&g))+K[i]+w[i])>>>0,t2=(((a>>>2|a<<30)^(a>>>13|a<<19)^(a>>>22|a<<10))+((a&b)^(a&c)^(b&c)))>>>0;
        q=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
      h[0]=(h[0]+a)>>>0;h[1]=(h[1]+b)>>>0;h[2]=(h[2]+c)>>>0;h[3]=(h[3]+d)>>>0;h[4]=(h[4]+e)>>>0;h[5]=(h[5]+f)>>>0;h[6]=(h[6]+g)>>>0;h[7]=(h[7]+q)>>>0;
    }
    return h.map(x=>x.toString(16).padStart(8,'0')).join('');
  }
  function artSize(b){
    if(b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47)return[(b[16]<<24|b[17]<<16|b[18]<<8|b[19])>>>0,(b[20]<<24|b[21]<<16|b[22]<<8|b[23])>>>0];
    if(b[0]===0xff&&b[1]===0xd8)for(let i=2;i<b.length-9;){if(b[i]!==0xff){i++;continue;}const m=b[i+1];
      if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return[b[i+7]<<8|b[i+8],b[i+5]<<8|b[i+6]];i+=2+(b[i+2]<<8|b[i+3]);}
    return[0,0];
  }
  function roomArt(key){
    const a=window.STAAR_ROOM_ART,pin=ROOM_ART_SHA[key];
    if(!a||!pin||a.room!==key||typeof a.dataUrl!=='string')return null;
    const reject=reason=>{report('exact-room-art-rejected',{room:key,reason});return null;};
    const head=/^data:image\/(jpeg|png);base64,/.exec(a.dataUrl);if(!head)return reject('not-a-picture');
    let bytes;try{const raw=atob(a.dataUrl.slice(head[0].length));bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);}catch{return reject('unreadable');}
    const sha256=sha256Hex(bytes);if(sha256!==pin)return reject('not-the-approved-master'); // only the exact approved master is ever shown as a room
    const [width,height]=artSize(bytes);
    if(width<640||height<360||Math.abs(width/height-16/9)>.02)return reject('wrong-shape');
    return {room:key,sha256,width,height,dataUrl:a.dataUrl};
  }
  // Per room: the artwork's own pixel grid, the home eye, the shell (width, distance to the far wall, height, floor behind
  // the viewer), upright mattes [x0,y0,x1,y1,distance,solid?] for what stands in the picture, extra solid boxes
  // [x,y,z,w,h,d], controls painted in the picture [matte,x0,y0,x1,y1,label,action] and the room's existing actions.
  const talk=labels=>labels.map((label,i)=>[label,'conversation:'+i]);
// B264: placement of the Tripo room candidates (height m, floor position, yaw); kept apart from the room definitions.
// B265 real-world scale from renders of each model: the people in the lounge stand ~1.7 m, the studio desk ~0.9 m; the
// creativity, staarverse and Toronto models are miniature dioramas, so they stand as ~1.3 m display pieces, never as room-sized walls.
// B273 each Tripo piece at the size of what it shows (a studio console a person sits at, a lounge sofa, a seated teddy),
// standing on the room's floor beside the picture: az is degrees round from the picture's centre (- left, + right),
// dist metres from the eye; it turns to face the visitor. lift raises a piece that floats (STARVERSE's islands).
const ROOM_VISUAL_PLACEMENT={'creativity':[{height:1.9,az:-78,dist:5}],'wellbeing':[{height:3.6,az:-74,dist:6.5}],'relationships':[{height:2.0,az:-78,dist:4.6},{height:1.5,az:80,dist:4}],'events':[{height:3.0,az:-74,dist:7},{height:1.7,az:80,dist:5}],'style':[{height:1.8,az:-80,dist:4.4},{height:2.8,az:82,dist:4.8}],'staarverse':[{height:3.0,az:-82,dist:9,lift:.6}],'staarsonic':[{height:2.8,az:-80,dist:5}],'home':[{height:2.4,az:-80,dist:4.6}]};
  const EXACT_ROOMS={
    diggitstaar:{grid:[1250,703],eye:[0,1.25,0],room:[12,6.5,4.4,3.5],floorZ:-1.5,route:[[0,0],[-3.4,0],[-3.4,2.9]],
      mesh:{scale:4.2,position:[0,0,-1.85],yaw:0},solids:[],
      mattes:{gmail:[50,90,240,414,2.45,1],ai:[236,136,484,404,2.75,1],editor:[482,183,806,427,2.9,1],workflow:[804,163,992,407,2.75,1],leads:[988,116,1232,314,2.45,1],
        tools:[988,310,1236,467,2.45,1],nav:[326,428,908,512,1.95],logo:[285,0,845,152,3.4],tablet:[2,436,250,604,1.35],visit:[1052,468,1250,592,1.45],globe:[196,406,298,528,1.6],mugStar:[898,380,1062,528,1.75]},
      body:[[372,598,868,703,.5],[862,535,1120,703,.62]],
      controls:[['gmail',56,96,236,408,'Gmail Connect','tool:gmail'],['ai',250,212,336,296,'Generate Video','tool:video'],['ai',341,214,411,296,'Generate Images','tool:images'],
        ['ai',414,220,478,296,'Write Scripts','tool:scripts'],['ai',250,304,336,390,'Voice & Narration','tool:voice'],['ai',341,304,411,390,'Design & Brand','tool:brand'],
        ['ai',414,304,479,392,'Campaign Builder','tool:campaign'],['editor',488,188,800,420,'Edit & Animate','tool:editor'],['workflow',810,168,986,402,'Project Workflow','tool:workflow'],
        ['leads',994,122,1226,308,'Leads & Opportunities','tool:leads'],['tools',994,316,1230,462,'Tools & Integrations','tool:integrations'],
        ['nav',334,438,428,506,'Dashboard','tool:dashboard'],['nav',431,438,506,506,'Projects','tool:projects'],['nav',509,438,586,506,'Workload','tool:workload'],['nav',589,438,661,506,'Calendar','tool:calendar'],
        ['nav',664,438,740,506,'Assets','tool:assets'],['nav',743,438,813,506,'Analytics','tool:analytics'],['nav',815,438,897,506,'Team','tool:team'],
        ['tablet',12,444,244,594,'DIGGITSTAAR Studio Portal','tool:dashboard'],['visit',1058,474,1246,586,'Visit DIGGITSTAAR.com','tool:website']],bar:[]},
    home:{grid:[1672,941],room:[20,15,7,4],solids:[[-.35,.5,-6,1.6,1,1.6]],
      mattes:{top:[10,15,1660,195,4.2],residence:[75,235,365,550,3.2],guardian:[55,580,485,720,2.7],orb:[535,285,795,640,6],house:[795,250,1335,525,9.5]},
      // B262: the residence's painted controls open its working tools; the dock's buttons are painted on the floor, so they are tapped on the floor
      controls:[['top',405,105,590,188,'My Residence','tool:rooms'],['top',592,120,772,194,'Smart Controls','tool:devices'],['top',775,122,932,198,'Security','tool:security'],
        ['top',935,118,1097,194,'Automations','tool:scenes'],['top',1100,108,1270,184,'Settings','tool:settings'],['residence',82,242,355,545,'Your Residence','tool:status'],
        ['guardian',60,585,480,715,'Guardian','conversation:0'],['floor',468,702,584,862,'Explore Rooms','tool:rooms'],['floor',624,702,740,862,'Control Devices','tool:devices'],
        ['floor',779,702,895,862,'Security Center','tool:security'],['floor',933,702,1050,862,'Daily Scenes','tool:scenes'],['floor',1088,702,1204,856,'More…','tool:more']],
      bar:talk(['Set up my rooms and routines','Plan my connected home','Organize meals and household tasks'])},
    creativity:{grid:[1672,941],room:[18,13,7,4],solids:[[0,.6,-6.2,3,1.2,3]],
      mattes:{nav:[0,210,195,795,2.4],chamber:[695,265,1115,700,6,1],film:[375,120,795,335,5.4],three:[195,285,615,505,5],writing:[325,475,745,655,4.6],fashion:[1075,120,1505,335,5.4],
        art:[1225,285,1645,505,5],library:[1075,485,1565,685,4.6],console:[335,650,1445,835,3.6],bar:[365,860,1215,930,2.2]},
      controls:[['bar',370,865,1210,925,'Guardian','conversation:0']],bar:talk(['Develop a creative brief','Plan a content series','Shape a new project'])},
    wellbeing:{grid:[1671,941],room:[34,24,16,4],solids:[[.3,.5,-9,2.4,1,2.4]],
      mattes:{nav:[15,170,112,655,2.4],tiles:[160,565,1545,680,3.1],connect:[85,686,1595,744,2.8],help:[160,750,1515,824,2.5],bar:[250,840,1235,905,2.2],hologram:[755,175,995,565,9]},
      controls:[['bar',255,845,1230,900,'Guardian','conversation:0']],bar:talk(['Plan movement and recovery','Build a better sleep routine','Prepare questions for an appointment'])},
    relationships:{grid:[1672,941],room:[18,14,8,4],solids:[[.6,.5,-7,2.6,1,2.6]],
      mattes:{sign:[180,35,525,305,6.5],menu:[1265,365,1515,725,3.3,1],cupid:[785,245,1125,595,7]},
      controls:[],bar:talk(['Draft a message in my voice','Plan time with someone','Prepare a difficult conversation'])},
    'relationships-singles':{grid:[1672,941],room:[18,14,8,4],solids:[],mattes:{},controls:[],bar:talk(['Draft a message in my voice','Plan time with someone','Prepare a difficult conversation'])},
    events:{grid:[1672,941],room:[24,18,10,4],solids:[],mattes:{},controls:[],bar:talk(['Plan a gathering','Find community activities to research','Prepare an event checklist'])},
    style:{grid:[1672,941],room:[16,13,7,4],solids:[[-.1,.5,-7,2.4,1,2.4]],
      mattes:{list:[35,85,340,840,2.5,1],categories:[410,655,1565,745,3.1],carousel:[355,750,1625,910,2.5],title:[635,5,1035,290,9],cylinder:[650,285,1005,565,7]},
      controls:[],bar:talk(['Style a RISING STAARFORM look','Build an outfit from my wardrobe','Compare brands for an occasion'])},
    // a vista: the picture hangs on a far shell, the viewer walks a glass deck above it
    staarverse:{grid:[1672,941],room:[90,60,40,4],deck:10,solids:[],
      mattes:{title:[555,55,1115,225,14],milo:[165,210,390,305,7],action:[105,445,335,540,6.5],arena:[160,690,420,795,6],racing:[1315,220,1535,320,7],lab:[1370,445,1620,540,6.5],library:[1220,705,1505,815,6]},
      controls:[],bar:talk(['Explore the STARVERSE universe','Design a character and mission','Plan a cooperative game session'])},
    staarsonic:{grid:[1670,941],room:[18,12,7,4],solids:[[0,.55,-3.9,6.2,1.1,1.5]],
      mattes:{vocal:[95,210,395,295,4.2],beat:[65,420,380,490,4],musicLibrary:[65,660,350,735,3.8],mix:[1285,220,1565,295,4.2],video:[1325,425,1605,490,4],live:[1325,660,1615,735,3.8],
        pads:[185,825,1485,930,2.3],headphones:[685,210,1005,505,6.5]},
      controls:[],bar:talk(['Build a playlist brief','Plan a music release','Find music for my mood'])},
    // B272 STAAR Work as its locked picture (bright Toronto command centre, 1671 x 941). Every painted tile is a control:
    // the six Work tools, the Connect My Workplace row, the four "My" cards and the Guardian bar. The painted portal list
    // stays picture: a room never sends the visitor to another portal by itself ("All worlds" leaves the room).
    work:{grid:[1671,941],room:[30,22,12,4],solids:[[0,.6,-9,8,1.2,5]],
      mattes:{title:[30,0,440,230,4.5],nav:[30,268,252,790,2.4,1],cards:[565,255,1235,415,8],tools:[338,602,1480,722,3.4],connect:[328,738,1485,826,2.9],
        bar:[280,852,1262,918,2.3],buttons:[1278,852,1425,918,2.3],hologram:[1395,110,1560,350,9]},
      controls:[['cards',570,258,720,412,'My Employment','tool:employer'],['cards',724,258,898,412,'My Businesses','tool:projects'],
        ['cards',902,258,1070,412,'My Career','conversation:0'],['cards',1074,258,1232,412,'My Teams','tool:workforce'],
        ['tools',342,605,520,719,'Schedule & Shifts','tool:schedule'],['tools',524,605,708,719,'Projects & Tasks','tool:projects'],
        ['tools',712,605,898,719,'Calendar & Meetings','tool:calendar'],['tools',902,605,1091,719,'Financial Command (CAD)','tool:finance'],
        ['tools',1095,605,1283,719,'Documents & Files','tool:documents'],['tools',1287,605,1476,719,'AI Workforce','tool:workforce'],
        ['connect',332,741,553,823,'Connect My Workplace','connections'],['connect',557,741,708,823,'Microsoft 365 / Outlook','work:microsoft365'],
        ['connect',712,741,886,823,'Google Workspace','work:google-docs'],['connect',890,741,1078,823,'Employer / HR','tool:employer'],
        ['connect',1082,741,1281,823,'Import Work Info','tool:import'],['connect',1285,741,1481,823,'Set Up Manually','tool:setup'],
        ['bar',284,855,1258,915,'Guardian','conversation:0'],['buttons',1281,855,1348,915,'Talk to Guardian','conversation:0'],['buttons',1356,855,1422,915,'Connection settings','connections']],
      bar:talk(['Organize my priorities','Prepare a client proposal','Plan a focused work session'])},
  };
  function exactRoom(art,cfg,key){
    const [GW,GH]=cfg.grid,EYE=new T.Vector3(...(cfg.eye??[0,1.6,0])),FOV=60,ASPECT=art.width/art.height,ty=Math.tan(FOV*Math.PI/360),tx=ty*ASPECT;
    const [RW,RD,RH,RF]=cfg.room,floorZ=cfg.floorZ??(RF-RD)/2,depth=RD+RF;
    const studio=new T.Group();studio.name='staar-exact-room';scene.add(studio);
    scene.background=new T.Color('#0b0a18');scene.fog=null;
    document.querySelector('#title').style.visibility='hidden'; // the room's name is on the app screen and in the picture itself
    const projector=new T.PerspectiveCamera(FOV,ASPECT,.05,160);projector.position.copy(EYE);projector.lookAt(EYE.x,EYE.y,EYE.z-1);projector.updateMatrixWorld(true);
    const projVP=new T.Matrix4().multiplyMatrices(projector.projectionMatrix,projector.matrixWorldInverse);
    const texture=new T.Texture();texture.colorSpace=T.NoColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;
    // a small soft copy of the same artwork: what the room looks like beyond the picture's edges (never inside them)
    const soft=document.createElement('canvas');soft.width=96;soft.height=54;const ambient=new T.CanvasTexture(soft);ambient.colorSpace=T.NoColorSpace;ambient.generateMipmaps=false;ambient.minFilter=T.LinearFilter;ambient.magFilter=T.LinearFilter;
    const calm=document.createElement('canvas');calm.width=16;calm.height=9;const haze=new T.CanvasTexture(calm);haze.colorSpace=T.NoColorSpace;haze.generateMipmaps=false;haze.minFilter=T.LinearFilter;haze.magFilter=T.LinearFilter;
    // B267 the picture's own light: its colours above and below, the colour of the room as a whole, and where its brightest
    // light is (upper part only: the bright tiles low in a picture are controls, not lamps). He is lit from these.
    let probeDone;const probeReady=new Promise(r=>probeDone=r);
    // His reflections are the room itself: the picture wrapped round him (in front, and mirrored behind the viewer, where
    // the room carries on), its top and bottom rows carried up to the ceiling and down to the floor.
    const roomWrap=mid=>{const c=document.createElement('canvas');c.width=512;c.height=256;const e=c.getContext('2d');e.imageSmoothingQuality='high';
      const half=()=>{e.drawImage(mid,0,0,384,6,0,0,256,64);e.drawImage(mid,0,210,384,6,0,192,256,64);e.drawImage(mid,0,0,384,216,0,64,256,128);};
      half();e.save();e.translate(512,0);e.scale(-1,1);half();e.restore();
      // the brand's gold stays gold: the room's colour shows in his highlights at half strength, a little brighter
      const img=e.getImageData(0,0,512,256),d=img.data;
      for(let i=0;i<d.length;i+=4){const l=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];for(let k=0;k<3;k++)d[i+k]=Math.min(255,(l+(d[i+k]-l)*.5)*1.3);}
      e.putImageData(img,0,0);return c;};
    const lightProbe=(ctx,mid)=>{const px=ctx.getImageData(0,0,96,54).data,at=(x,y)=>{const i=(Math.min(53,Math.max(0,y))*96+Math.min(95,Math.max(0,x)))*4;return[px[i]/255,px[i+1]/255,px[i+2]/255];};
      const mean=(x0,y0,x1,y1)=>{const m=[0,0,0];let n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const c=at(x,y);m[0]+=c[0];m[1]+=c[1];m[2]+=c[2];n++;}return m.map(v=>v/n);};
      const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],cells=[];
      for(let y=0;y<35;y++)for(let x=0;x<96;x++)cells.push([lum(at(x,y)),x,y]);cells.sort((a,b)=>b[0]-a[0]);
      const hi=cells.slice(0,Math.round(cells.length*.04)),key=[0,0,0];let u=0,v=0;
      for(const[,x,y]of hi){u+=x;v+=y;const c=at(x,y);key[0]+=c[0];key[1]+=c[1];key[2]+=c[2];}
      u=(u/hi.length+.5)/96;v=(v/hi.length+.5)/54;
      probeDone({wrap:roomWrap(mid),top:mean(0,0,96,18),bottom:mean(0,36,96,54),all:mean(0,0,96,54),key:key.map(c=>c/hi.length),keyUV:[u,v],
        keyDir:new T.Vector3((2*u-1)*tx,(1-2*v)*ty,-1).normalize(),
        sample:(su,sv)=>{const x=Math.round(su*95),y=Math.round(sv*53);return mean(x-3,y-3,x+4,y+4);}});};
    const image=new Image();image.onload=()=>{texture.image=image;texture.needsUpdate=true;
      const mid=document.createElement('canvas');mid.width=384;mid.height=216;const mc=mid.getContext('2d');mc.imageSmoothingQuality='high';mc.drawImage(image,0,0,384,216);
      const sc=soft.getContext('2d');sc.imageSmoothingQuality='high';sc.drawImage(mid,0,0,96,54);ambient.needsUpdate=true;
      const hc=calm.getContext('2d');hc.imageSmoothingQuality='high';hc.drawImage(soft,0,0,16,9);haze.needsUpdate=true;
      try{lightProbe(sc,mid);}catch{probeDone(null);}
      requestDraw();report('exact-room-art-ready',{room:key,sha256:art.sha256});};image.src=art.dataUrl;
    const depthTarget=new T.WebGLRenderTarget(2048,1152,{depthBuffer:true});depthTarget.depthTexture=new T.DepthTexture(2048,1152,T.UnsignedIntType);
    // Raw values in, raw values out: no tone mapping, no fog, no colour conversion, so the home view is the artwork.
    // B262 surfaces beyond the picture are the room's own architecture, never stretched, mirrored or blurred art: walls
    // and ceiling in the picture's own colours at its nearest edge (a 16 x 9 average, so no detail is copied), and a
    // polished floor that truly reflects the room above it (a mirrored camera render, Guardian included).
    const mirrorTarget=new T.WebGLRenderTarget(512,512),mirrorVP=new T.Matrix4(),blank=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);blank.needsUpdate=true;
    const projected=base=>new T.ShaderMaterial({uniforms:{art:{value:texture},ambient:{value:ambient},haze:{value:haze},depthMap:{value:depthTarget.depthTexture},projVP:{value:projVP},base:{value:new T.Color(base)},ready:{value:0},eye:{value:EYE},tanHalf:{value:new T.Vector2(tx,ty)},texel:{value:new T.Vector2(1/2048,1/1152)},
      mirror:{value:blank},mirrorVP:{value:mirrorVP},floorFlag:{value:0},mirrorReady:{value:0},accent:{value:new T.Vector3()},roomBox:{value:new T.Vector4(RW/2,-RD,RF,RH)}},side:T.DoubleSide,
      vertexShader:'uniform mat4 projVP;varying vec4 vProj;varying vec3 vNormal;varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vProj=projVP*w;vNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader:'uniform sampler2D art;uniform sampler2D ambient;uniform sampler2D haze;uniform sampler2D depthMap;uniform sampler2D mirror;uniform mat4 mirrorVP;uniform vec3 base;uniform vec3 eye;uniform vec2 tanHalf;uniform vec2 texel;uniform float ready;uniform float floorFlag;uniform float mirrorReady;uniform vec3 accent;uniform vec4 roomBox;varying vec4 vProj;varying vec3 vNormal;varying vec3 vWorld;'+
        'void main(){vec3 N=normalize(vNormal);float l=.62+.38*max(dot(N,normalize(vec3(.3,.9,.4))),0.);if(ready<.5){gl_FragColor=vec4(base*l,1.);return;}'+
        // where this surface lies in the picture's own view, and how far beyond the picture's edge (0 inside)
        'vec3 d=vWorld-eye;float az=atan(d.x,-d.z),m=atan(tanHalf.x),pv=d.y/max(length(d.xz),.0001)/max(cos(clamp(az,-m,m)),.05)/tanHalf.y;'+
        'float edge=max(max(abs(az)-m,0.),max(abs(pv)-1.,0.)*atan(tanHalf.y));'+
        'vec2 eu=clamp(vec2(tan(clamp(az,-m,m))/tanHalf.x,pv)*.5+.5,0.,1.);vec3 tone=texture2D(haze,eu).rgb;'+
        // B273 the picture's colour, not its grey average: an average of a vivid edge is muddier than the edge itself
        'tone=mix(tone,texture2D(haze,vec2(1.-eu.x,eu.y)).rgb,.5*smoothstep(m,3.14159,abs(az)));'+ // behind the visitor the two edges meet: blended, no seam
        'tone=clamp(mix(vec3(dot(tone,vec3(.2126,.7152,.0722))),tone,1.4),0.,1.);'+
        // the room's own surfaces: polished floor with a true reflection, ceiling, walls
        'vec3 room;if(floorFlag>.5&&N.y>.7){vec4 mp=mirrorVP*vec4(vWorld,1.);vec2 mu=mp.xy/mp.w*.5+.5;'+
        'vec3 refl=(mirrorReady>.5&&mp.w>0.&&abs(mu.x-.5)<.5&&abs(mu.y-.5)<.5)?(texture2D(mirror,mu).rgb*.28+(texture2D(mirror,mu+vec2(.009,0.)).rgb+texture2D(mirror,mu-vec2(.009,0.)).rgb+texture2D(mirror,mu+vec2(0.,.012)).rgb+texture2D(mirror,mu-vec2(0.,.012)).rgb)*.18):vec3(0.);'+
        'float fres=.22+.45*pow(1.-max(dot(normalize(eye-vWorld),N),0.),2.);room=tone*.5+refl*fres;'+
        // the cove light along the walls pools on the floor beside them
        'float dw=min(roomBox.x-abs(vWorld.x),min(vWorld.z-roomBox.y,roomBox.z-vWorld.z));room+=accent*exp(-max(dw,0.)*1.6)*.32;}'+
        // B273 one room: the walls and ceiling carry the picture's edge colour at close to its own brightness (they were
        // drawn at half or less, so turning from the picture met a dark void); the walls lighten a touch toward the top
        'else if(N.y>.7)room=tone*.5;'+ // other upward surfaces (a sky deck's distant ground, the tops of fittings)
        'else if(N.y<-.7)room=tone*.62+accent*.1;else{'+
        // the walls as architecture: panels with fine seams every 2.4 m, and the picture's own accent light in a cove
        // strip at the floor and at the ceiling (its colour only, never its detail)
        'float a=abs(N.x)>.5?vWorld.z:vWorld.x,f=fract(a/2.4+.5),seam=smoothstep(0.,.008,f)*smoothstep(1.,.992,f);'+
        'room=tone*(.84+.12*smoothstep(0.,6.,vWorld.y))*l*(.86+.14*seam)+accent*(exp(-abs(vWorld.y)*5.)*.55+exp(-abs(roomBox.w-vWorld.y)*4.)*.4);}'+
        // inside the picture: the artwork itself, untouched, on every surface its camera can see (the farthest of the
        // five nearest depth samples, so a surface seen at a shallow angle or beside an edge is never speckled).
        // A surface that camera cannot see (uncovered behind something standing in the picture when the visitor moves)
        // is filled from the picture's own surroundings at that spot, softly: the usual fill for an uncovered gap.
        'if(vProj.w>0.){vec3 n=vProj.xyz/vProj.w;if(abs(n.x)<=1.&&abs(n.y)<=1.){vec2 uv=n.xy*.5+.5;'+
        'float far=max(texture2D(depthMap,uv).r,max(max(texture2D(depthMap,uv+vec2(texel.x,0.)).r,texture2D(depthMap,uv-vec2(texel.x,0.)).r),max(texture2D(depthMap,uv+vec2(0.,texel.y)).r,texture2D(depthMap,uv-vec2(0.,texel.y)).r)));'+
        'gl_FragColor=vec4(n.z*.5+.5<=far+.00004?texture2D(art,uv).rgb:texture2D(ambient,uv).rgb*.8,1.);return;}}'+
        // beyond its edges: a short soft seam from the picture's own edge colour into the room's surfaces
        'gl_FragColor=vec4(mix(texture2D(ambient,eu).rgb*.85,room,smoothstep(0.,.07,edge)),1.);}'});
    const mats=[];
    const add=(geometry,base,role,x=0,y=0,z=0)=>{const m=new T.Mesh(geometry,projected(base));mats.push(m.material);m.position.set(x,y,z);
      if(role)m.userData.staarCollisionRole=role;studio.add(m);return m;};
    const ray=(u,v)=>new T.Vector3((2*u-1)*tx,(1-2*v)*ty,-1).normalize();
    // a flat matte through an artwork rectangle, on a plane facing the eye at distance d
    const matte=([x0,y0,x1,y1,d,solid],base='#3a2c8a')=>{
      const u0=x0/GW,v0=y0/GH,u1=x1/GW,v1=y1/GH,c=ray((u0+u1)/2,(v0+v1)/2),P=EYE.clone().addScaledVector(c,d),n=c.clone().negate();
      const hit=(u,v)=>{const r=ray(u,v),t=P.clone().sub(EYE).dot(n)/r.dot(n);return EYE.clone().addScaledVector(r,t);};
      const pts=[hit(u0,v1),hit(u1,v1),hit(u1,v0),hit(u0,v0)],g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pts.flatMap(p=>[p.x,p.y,p.z]),3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
      const m=add(g,base,solid?'solid':null);m.userData.studioPlane={n,hit};return m;};
    // shell: the created floor (walkable), ceiling and four solid walls; a vista room is a far shell around a walkable deck
    const cz=floorZ;
    // (the deck and its rails are collision only: unseen, so the vista stays one whole picture as the visitor moves)
    const unseen=m=>{m.material=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});m.userData.staarUnseen=true;return m;};
    if(cfg.deck){const s=cfg.deck;unseen(add(new T.PlaneGeometry(s,s).rotateX(-Math.PI/2),'#dfe6f5','walkable',0,0,0));
      for(const [x,z,w,d] of[[0,-s/2,s,.12],[0,s/2,s,.12],[-s/2,0,.12,s],[s/2,0,.12,s]])unseen(add(new T.BoxGeometry(w,1.05,d),'#cfe0ff','solid',x,.525,z));
      add(new T.PlaneGeometry(RW,depth).rotateX(-Math.PI/2),'#1a1440',null,0,-18,cz).userData.staarBackdrop=true;} // the vista below the deck is scenery, not the room's floor
    else add(new T.PlaneGeometry(RW,depth).rotateX(-Math.PI/2),'#eef1f7','walkable',0,0,cz).material.uniforms.floorFlag.value=1;
    add(new T.PlaneGeometry(RW,depth).rotateX(Math.PI/2),'#f4f5fa',null,0,RH,cz);
    const wallY=cfg.deck?RH/2-9:RH/2,wallH=cfg.deck?RH+18:RH;
    add(new T.BoxGeometry(RW,wallH,.2),'#9fb4e8','solid',0,wallY,-RD);add(new T.BoxGeometry(RW,wallH,.2),'#e8ebf3','solid',0,wallY,RF);
    for(const s of[-1,1])add(new T.BoxGeometry(.2,wallH,depth),'#cfd8f0','solid',RW/2*s,wallY,cz);
    for(const [x,y,z,w,h,d] of cfg.solids)add(new T.BoxGeometry(w,h,d),'#f7f7fa','solid',x,y,z);
    const mattes=Object.fromEntries(Object.entries(cfg.mattes).map(([name,m])=>[name,matte(m)]));
    // controls painted on the floor (B262) are tapped where the floor carries them: the walkable floor plane itself
    mattes.floor={userData:{studioPlane:{n:new T.Vector3(0,1,0),hit:(u,v)=>{const r=ray(u,v);return EYE.clone().addScaledVector(r,-EYE.y/Math.min(r.y,-1e-4));}}}};
    const body=(cfg.body??[]).map(m=>matte(m,'#1a1a1a')); // the seated viewer's own legs and hand: home view only
    studio.children[0].onBeforeRender=(_r,_s,cam)=>{const home=cam.position.distanceTo(EYE)<.03;for(const b of body)b.visible=home;};
    // depth from the home viewpoint, once: a surface the artwork's camera cannot see never receives the artwork
    // It is drawn with a plain material: the room's own materials read this depth texture, and WebGL refuses to draw
    // with a texture that is also the target being drawn to.
    const depthPass=()=>{const plain=new T.MeshBasicMaterial({side:T.DoubleSide}),own=[];
      studio.traverse(m=>{if(m.isMesh&&!m.userData.staarUnseen){own.push([m,m.material]);m.material=plain;}});
      renderer.setRenderTarget(depthTarget);renderer.clear();renderer.render(studio,projector);renderer.setRenderTarget(null);
      for(const [m,material] of own)m.material=material;plain.dispose();};
    depthPass();
    // B270 relief. The picture's own depth (Depth Anything V2 Small, measured once from the approved master and keyed
    // to its hash) shapes a surface the artwork is projected onto, so whatever stands in the room stands out from the
    // walls behind it as the view moves, instead of lying flat on them. It is calibrated to this room in metres against
    // the room's own walls and painted planes, and never reaches past the walls. From the artwork's own camera it is
    // the picture pixel for pixel. It draws over the walls and under the Guardian (he is never hidden by it), leaves
    // the floor alone (the floor keeps its true reflection) and is never solid, walkable or used to place him.
    const buildRelief=()=>{
      const R=ROOM_RELIEF?.rooms?.[key];
      if(!R||R.sha256!==art.sha256||cfg.deck)return null;
      const W=R.w,H=R.h,raw=Uint8Array.from(atob(R.data),c=>c.charCodeAt(0));if(raw.length!==W*H)return null;
      const targets=[];studio.updateMatrixWorld(true);studio.traverse(m=>{if(m.isMesh&&!m.userData.staarUnseen)targets.push(m);});
      const caster=new T.Raycaster(),pairs=[];
      for(let j=1;j<H;j+=3)for(let i=1;i<W;i+=3){const r=ray(i/(W-1),j/(H-1));caster.set(EYE,r);const hit=caster.intersectObjects(targets,false)[0];
        if(hit&&hit.distance>.5)pairs.push([raw[j*W+i]/255,1/(hit.distance*-r.z)]);}
      if(pairs.length<50)return null;
      // inverse depth is the model's affine scale: fit 1/z = a*d + b, keeping the points that agree (painted UI and
      // the hand-set planes disagree in places; the walls and floor carry the fit)
      let a=0,b=0,keep=pairs;
      for(let it=0;it<5;it++){let sx=0,sy=0,sxx=0,sxy=0;const n=keep.length;for(const[x,y]of keep){sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;}
        const den=n*sxx-sx*sx;if(Math.abs(den)<1e-12)return null;a=(n*sxy-sx*sy)/den;b=(sy-a*sx)/n;
        const res=pairs.map(([x,y])=>Math.abs(a*x+b-y)),sorted=[...res].sort((p,q)=>p-q),lim=Math.max(1e-4,sorted[Math.floor(sorted.length*.6)]*2.5);
        keep=pairs.filter((_,k)=>res[k]<=lim);}
      if(!(a>0))return null;
      const boxExit=r=>{const t=[];if(r.x)t.push(((r.x>0?RW/2:-RW/2)-EYE.x)/r.x);if(r.y)t.push(((r.y>0?RH:0)-EYE.y)/r.y);if(r.z)t.push(((r.z<0?-RD:RF)-EYE.z)/r.z);
        return Math.min(...t.filter(v=>v>0));};
      const pos=new Float32Array(W*H*3),dist=new Float32Array(W*H);
      for(let j=0;j<H;j++)for(let i=0;i<W;i++){const k=j*W+i,r=ray(i/(W-1),j/(H-1)),inv=a*raw[k]/255+b,wall=boxExit(r)*.985;
        let t=Math.max(.9,Math.min(wall,inv>1e-4?1/inv/-r.z:wall));
        if(r.y<0){const tf=EYE.y/-r.y;if(t>tf*.8)t=tf;} // what the model sees as floor is the floor (and is left to it)
        dist[k]=t;pos[k*3]=EYE.x+r.x*t;pos[k*3+1]=EYE.y+r.y*t;pos[k*3+2]=EYE.z+r.z*t;}
      // no skin stretched across a jump in depth: the wall behind (with the same picture on it) shows there instead
      const index=[];
      for(let j=0;j<H-1;j++)for(let i=0;i<W-1;i++){const p=j*W+i,q=p+1,u=p+W,o=u+1;
        for(const tri of[[p,u,q],[q,u,o]]){const d=tri.map(x=>dist[x]);if(Math.max(...d)/Math.min(...d)<1.35)index.push(...tri);}}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setIndex(index);g.computeVertexNormals();
      const material=projected('#000000');material.depthWrite=false;
      material.fragmentShader=material.fragmentShader.replace('void main(){','void main(){if(vWorld.y<.05)discard;');
      mats.push(material);
      const mesh=new T.Mesh(g,material);mesh.renderOrder=1;mesh.frustumCulled=false;mesh.name='staar-room-relief';
      Object.assign(mesh.userData,{staarBackdrop:true,staarLightingOnly:true,staarRoomRelief:true});
      scene.add(mesh);
      report('exact-room-relief',{room:key,scale:+a.toFixed(4),offset:+b.toFixed(4),fitPoints:keep.length,of:pairs.length,triangles:index.length/3});
      return mesh;};
    const relief=buildRelief();
    // B270 a living view: as you look round, your eyes move the way a head does (they sit in front of the neck), and
    // at rest the view drifts by a centimetre or two, so the room's depth reads like a real place. The opening view is
    // still the artwork exactly. Off with Reduce Motion, while walking, and in a room without relief.
    const lookDir=new T.Vector3(),headAt=new T.Vector3();let headSince=null;
    const headOffset=t=>{
      if(reduced||!relief||camera.position.distanceTo(EYE)>.05)return null;
      headSince??=t;const k=Math.min(1,Math.max(0,(t-headSince-3)/4));
      lookDir.subVectors(controls.target,camera.position).normalize();
      return headAt.set(lookDir.x*.35+.016*k*Math.sin(t*.55),lookDir.y*.35+.009*k*Math.sin(t*.41+1.2),(lookDir.z+1)*.35);};
    // B262: a room's recovered architecture (a Tripo mesh fitted to the picture) is solid to the walker and to the
    // Guardian's placement. The archive's downloadable meshes are untextured low-poly shapes, so in this build they
    // shape collision only and are not drawn: drawn bare they look worse than the picture they would replace. The
    // textured 4K masters are the visual candidates (see room-meshes/README.md).
    const meshReady=cfg.mesh&&ROOM_MESHES[key]?new Promise(resolve=>{
      const bin=Uint8Array.from(atob(ROOM_MESHES[key]),c=>c.charCodeAt(0));
      offlineGltfLoader().parse(bin.buffer,'',gltf=>{
        const root=gltf.scene,{scale,position,yaw}=cfg.mesh;root.scale.setScalar(scale);root.rotation.y=yaw;root.updateMatrixWorld(true);
        const box=new T.Box3().setFromObject(root),c=box.getCenter(new T.Vector3());
        root.position.set(position[0]-c.x,position[1]-box.min.y,position[2]-c.z);
        root.traverse(m=>{if(!m.isMesh)return;m.material=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
          m.userData.staarUnseen=true;m.userData.staarCollisionRole='solid';m.userData.staarRoomMesh=true;});
        root.name='staar-room-mesh';studio.add(root);studio.updateMatrixWorld(true);
        if(window.STAAR_GUARDIAN_QA===true)window.__staarRoomMesh=root;
        let tris=0;root.traverse(m=>{if(m.isMesh)tris+=(m.geometry.index?m.geometry.index.count:m.geometry.attributes.position.count)/3;});
        report('exact-room-mesh',{room:key,triangles:tris,size:new T.Box3().setFromObject(root).getSize(new T.Vector3()).toArray().map(v=>+v.toFixed(2))});
        requestDraw();resolve();
      },()=>{report('exact-room-mesh-unavailable',{room:key});resolve();});
    }):Promise.resolve();
    // B273 a soft contact shadow under each piece, so it stands on the floor instead of hovering over it
    const blob=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=g.createRadialGradient(64,64,6,64,64,62);
      r.addColorStop(0,'rgba(0,0,0,.85)');r.addColorStop(.55,'rgba(0,0,0,.42)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128);
      const t=new T.CanvasTexture(c);t.colorSpace=T.NoColorSpace;return t;})();
    const loadVisual=(b64,place,idx)=>new Promise(resolve=>{
      const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      offlineGltfLoader().parse(bin.buffer,'',gltf=>{
        const root=gltf.scene,{height}=place,lift=place.lift??0;
        // where it stands: round from the picture's centre at a set distance, inside the room
        let px=place.position?.[0]??0,pz=place.position?.[2]??0;
        if(place.az!=null){const a=place.az*Math.PI/180;px=EYE.x+Math.sin(a)*place.dist;pz=EYE.z-Math.cos(a)*place.dist;}
        const faceYaw=()=>Math.atan2(EYE.x-px,EYE.z-pz); // a Tripo piece's front faces +z
        root.rotation.y=place.az!=null?faceYaw():place.yaw;root.updateMatrixWorld(true);
        const b0=new T.Box3().setFromObject(root);let scale=height/Math.max(.001,b0.getSize(new T.Vector3()).y);
        root.scale.setScalar(scale);root.updateMatrixWorld(true);
        let box=new T.Box3().setFromObject(root);const size=()=>box.getSize(new T.Vector3());
        // never through a wall: shrink only if it cannot fit at all, then keep it inside with a margin
        const roomX=RW-.7,roomZ=depth-.7,s0=size(),fit=Math.min(1,roomX/Math.max(.001,s0.x),roomZ/Math.max(.001,s0.z),(RH-lift-.2)/Math.max(.001,s0.y));
        if(fit<1){scale*=fit;root.scale.setScalar(scale);root.updateMatrixWorld(true);box=new T.Box3().setFromObject(root);}
        const half=size(),inside=()=>{const lx=RW/2-.35-half.x/2;px=Math.max(-lx,Math.min(lx,px));pz=Math.max(-RD+.35+half.z/2,Math.min(RF-.35-half.z/2,pz));};
        inside();
        // The approved picture is the opening view, so a placed piece must stay out of that view: slide it outward
        // along x (inside the room) and then toward the viewer until its padded box leaves the opening frustum.
        const fr=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(projector.projectionMatrix,projector.matrixWorldInverse));
        const side=px<EYE.x?-1:1,limit=RW/2-.35-half.x/2;let moved=0;
        const clear=()=>!fr.intersectsBox(new T.Box3(new T.Vector3(px-half.x/2-.2,lift,pz-half.z/2-.2),new T.Vector3(px+half.x/2+.2,lift+half.y,pz+half.z/2+.2)));
        while(!clear()&&moved<80){moved++;if(Math.abs(px)<limit)px+=side*.2;else pz+=.2;}
        const c=box.getCenter(new T.Vector3());
        root.position.set(px-c.x,lift-box.min.y,pz-c.z);
        root.traverse(m=>{if(!m.isMesh)return;if(lift<=.05)m.userData.staarCollisionRole='solid';m.userData.staarRoomVisual=true;m.frustumCulled=true;m.renderOrder=2;
          // lit by the room: the picture's own light and reflections (scene lights and environment, set from the picture)
          const mats=Array.isArray(m.material)?m.material:[m.material];for(const mt of mats)if(mt&&'envMapIntensity' in mt){mt.envMapIntensity=1;mt.needsUpdate=true;}});
        root.name='staar-room-visual';studio.add(root);
        if(lift<.05){const sh=new T.Mesh(new T.PlaneGeometry(half.x*1.3,half.z*1.3).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false,color:'#000000',opacity:.7}));
          sh.position.set(px,.012,pz);sh.rotation.y=root.rotation.y;sh.renderOrder=1;sh.name='staar-room-visual-shadow';sh.userData.staarBackdrop=true;studio.add(sh);}
        studio.updateMatrixWorld(true);
        if(window.STAAR_GUARDIAN_QA===true){window.__staarRoomVisuals=(window.__staarRoomVisuals||[]);window.__staarRoomVisuals[idx]=root;if(idx===0)window.__staarRoomVisual=root;}
        let tris=0;root.traverse(m=>{if(m.isMesh)tris+=(m.geometry.index?m.geometry.index.count:m.geometry.attributes.position.count)/3;});
        report('exact-room-visual',{room:key,idx,clearOfPicture:clear(),slid:moved,fit:+fit.toFixed(2),at:[+px.toFixed(2),+pz.toFixed(2)],triangles:tris,size:new T.Box3().setFromObject(root).getSize(new T.Vector3()).toArray().map(v=>+v.toFixed(2))});
        requestDraw();resolve();
      },()=>{report('exact-room-visual-unavailable',{room:key,idx});resolve();});
    });
    // B273 the room is lit by its own picture from the start (Guardian or not): sky and ground colour from the picture's
    // top and bottom, and reflections from the picture wrapped round the room. The Guardian's own light rig refines this.
    probeReady.then(probe=>{
      if(!probe)return;
      const tint=(c,sat,light)=>{const col=new T.Color().setRGB(c[0],c[1],c[2],T.SRGBColorSpace),hsl={};col.getHSL(hsl);return col.setHSL(hsl.h,Math.min(1,hsl.s*sat),light);};
      const L=.2126*probe.all[0]+.7152*probe.all[1]+.0722*probe.all[2],hemi=sceneLights.hemi,[keyLight]=sceneLights.dirs;
      hemi.color.copy(tint(probe.top,1,.66));hemi.groundColor.copy(tint(probe.bottom,1,.46));hemi.intensity=1.2+1.6*L;
      if(keyLight){keyLight.color.copy(tint(probe.key,1,.74));keyLight.position.copy(EYE).addScaledVector(probe.keyDir,14);keyLight.target.position.set(EYE.x,1,EYE.z);keyLight.intensity=3;}
      try{const wrap=new T.CanvasTexture(probe.wrap);wrap.colorSpace=T.SRGBColorSpace;wrap.mapping=T.EquirectangularReflectionMapping;
        const pmrem=new T.PMREMGenerator(renderer),target=pmrem.fromEquirectangular(wrap);pmrem.dispose();wrap.dispose();
        scene.environment=target.texture;scene.environmentIntensity=1.1;}catch{renderer.setRenderTarget(null);}
      // the picture's accent colour for the room's cove light: its most vivid bright colour (a bright pixel counts by
      // how saturated it is), not its brightest spot, which is often a white highlight
      let accent=[0,0,0];try{const d=soft.getContext('2d').getImageData(0,0,96,54).data,acc=[0,0,0];let wsum=0;
        for(let i=0;i<d.length;i+=4){const r=d[i]/255,g=d[i+1]/255,b=d[i+2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),sv=mx>0?(mx-mn)/mx:0,w=sv*sv*mx*(mx>.45?1:0);
          acc[0]+=r*w;acc[1]+=g*w;acc[2]+=b*w;wsum+=w;}
        if(wsum>0){const c=acc.map(v=>v/wsum),cl=.2126*c[0]+.7152*c[1]+.0722*c[2],sat=c.map(v=>Math.max(0,cl+(v-cl)*1.3)),top=Math.max(.001,...sat);accent=sat.map(v=>v/top*.95);}}catch{}
      for(const m of mats)m.uniforms.accent.value.set(...accent);
      report('exact-room-light',{room:key,ambient:+L.toFixed(3),accent:accent.map(v=>+v.toFixed(2))});requestDraw();
    });
    const visualReady=ROOM_VISUAL_PLACEMENT[key]&&ROOM_VISUALS[key]?Promise.all(ROOM_VISUALS[key].map((g,i)=>ROOM_VISUAL_PLACEMENT[key][i]?loadVisual(g,ROOM_VISUAL_PLACEMENT[key][i],i):Promise.resolve())):Promise.resolve();
    for(const m of mats)m.uniforms.ready.value=1;
    if(!readOnly){
      // controls painted in the picture are tappable exactly where they are painted, on the surface they are painted on
      for(const [host,x0,y0,x1,y1,label,action] of [...cfg.controls,...(ROOM_CONTROLS[key]||[])]){
        // B265: a numeric host is a plane that many metres in front of the eye (controls of the locked room masters)
        const plane=typeof host==='number'?{n:new T.Vector3(0,0,1),hit:(u,v)=>new T.Vector3((2*u-1)*tx*host,EYE.y+(1-2*v)*ty*host,EYE.z-host)}:mattes[host].userData.studioPlane;
        const {hit,n}=plane,pts=[hit(x0/GW,y1/GH),hit(x1/GW,y1/GH),hit(x1/GW,y0/GH),hit(x0/GW,y0/GH)].map(p=>p.addScaledVector(n,.008));
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flatMap(p=>[p.x,p.y,p.z]),3));g.setIndex([0,1,2,0,2,3]);
        const m=new T.Mesh(g,new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));m.userData={label,action};studio.add(m);clickable.push(m);}
      for(const [label,action] of cfg.bar){const g=new T.Group();g.userData={label,action,barOnly:true};clickable.push(g);}
    }
    // the home view is the artwork's camera; dragging looks around from that spot (exact), it never orbits away
    // B261 lens. The whole picture is always in view, in a band, at the picture's own 60 degrees: centred on a wide
    // screen, at the top of a tall one. The room carries on around the band through the same camera. In the app the
    // scene's own controls sit outside the band: in a side margin when there is room, else below it.
    const appChrome=window.STAAR_ROOM_APP_CHROME===true;
    if(appChrome){document.querySelector('footer').style.display='none'; // in the app the room's actions are native (Tools)
      const css=document.createElement('style');css.textContent='body[data-room-layout] #title{display:none}body[data-room-layout="wide"] [role="group"]{right:12px!important;bottom:16px!important}'+
        'body[data-room-layout="narrow"] [role="group"]{right:12px!important;bottom:12px!important}body[data-room-layout="narrow"] header{inset:auto auto 12px 12px}';document.head.appendChild(css);}
    const lens=(w,h)=>{
      let bh=Math.min(h,w/ASPECT),layout='fill';
      if(appChrome){const side=164,wideH=Math.min(h,w/ASPECT,(w-2*side)/ASPECT),narrowH=Math.min(h-108,w/ASPECT);
        layout=wideH>=narrowH?'wide':'narrow';bh=Math.max(40,layout==='wide'?wideH:narrowH);document.body.dataset.roomLayout=layout;}
      // B266 immersive: on a screen taller than it is wide the picture fills the height (its own camera, so the opening
      // view is still the artwork, pixel for pixel), centred; only a slim reflective floor stays below it for the walk
      // pad. Drag to look across the rest of the picture. Wide screens keep the whole picture in view.
      if(h>w*1.05){bh=Math.max(40,h-(appChrome?108:Math.round(h*.1)));layout='immersive';if(appChrome)document.body.dataset.roomLayout='narrow';}
      const band={x:(w-bh*ASPECT)/2,y:0,w:bh*ASPECT,h:bh},px=bh/(2*ty),cx=band.x+band.w/2,cy=band.h/2,halfW=Math.max(cx,w-cx),halfH=Math.max(cy,h-cy);
      camera.fov=Math.min(170,2*Math.atan(halfH/px)*180/Math.PI);camera.aspect=halfW/halfH;
      camera.setViewOffset(2*halfW,2*halfH,halfW-cx,halfH-cy,w,h);camera.updateProjectionMatrix();
      document.body.dataset.roomBand=JSON.stringify({x:Math.round(band.x),y:0,w:Math.round(band.w),h:Math.round(band.h),screen:[w,h],layout});
    };
    camera.near=.05;camera.far=200;lens(viewWidth,viewHeight);camera.position.copy(EYE);controls.target.set(EYE.x,EYE.y,EYE.z-.01);
    controls.enableZoom=false;controls.enablePan=false;controls.minDistance=.005;controls.maxDistance=.02;controls.rotateSpeed=-.35;
    controls.minPolarAngle=Math.PI/2-.42;controls.maxPolarAngle=Math.PI/2+.42;controls.minAzimuthAngle=-Infinity;controls.maxAzimuthAngle=Infinity;
    controls.update();controls.saveState();
    // walking: spawn where the viewer stands, and a short reviewed route on the created floor
    const navFrame=new T.Object3D();navFrame.rotation.x=-Math.PI/2;navFrame.userData.staarNavigationCandidate={testedFreeStart:[0,0],capsuleRadiusM:WALK_RADIUS_M,
      routePointsM:cfg.route??[[0,0],[0,-1.2],[1.5,-1.2]],verticalSliceM:[0,1.7]};
    scene.add(navFrame);navFrame.updateMatrixWorld(true);
    // B261 Guardian framing. Where the picture is panels edge to edge he has a standing zone beside it. The camera turns
    // to him by itself when he lands, moves or speaks, and turns back to where the visitor was looking when he is done.
    // A touch on the room always wins: it stops the turn at once and holds it off for a while.
    const frame={until:0,k:0,from:null,holdOff:0,landed:false,last:0};
    const angles=v=>[Math.atan2(-v.x,-v.z),Math.asin(Math.max(-1,Math.min(1,v.y)))];
    const frameTick=()=>{
      const zone=exactWalk.guardian,flight=roomGuardianFlight;
      if(!zone||zone.inHomeView!==false||!flight||flight.active||!flight.mount)return;
      const now=performance.now(),dt=Math.min(.1,(now-(frame.last||now))/1000);frame.last=now;
      if(!frame.landed){frame.landed=true;frame.until=now+5200;}
      if((guardianLocomotion&&guardianLocomotion.snapshot().phase!=='idle')||now-guardianSpeechAt<500)frame.until=Math.max(frame.until,now+3200);
      const want=now<frame.until&&now>frame.holdOff;
      if(!want&&frame.k<=0)return;
      if(want&&frame.k<=0)frame.from=controls.target.clone().sub(camera.position).normalize();
      frame.k=Math.max(0,Math.min(1,frame.k+(want?dt:-dt)/.9));
      const g=flight.mount.position,to=new T.Vector3(g.x-camera.position.x,g.y+flight.spot.standHeight*.55-camera.position.y,g.z-camera.position.z).normalize();
      const [y0,p0]=angles(frame.from),[y1,p1]=angles(to),e=frame.k*frame.k*(3-2*frame.k);
      let turn=y1-y0;turn=Math.atan2(Math.sin(turn),Math.cos(turn));
      const yaw=y0+turn*e,pitch=p0+(p1-p0)*e;
      controls.target.copy(camera.position).add(new T.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(.01));
      controls.update();requestDraw();
    };
    controls.addEventListener('start',()=>{frame.k=0;frame.until=0;frame.holdOff=performance.now()+8000;});
    const mirrorCam=new T.PerspectiveCamera(),floorMeshes=studio.children.filter(m=>m.material?.uniforms?.floorFlag?.value===1),tmp=new T.Vector3(),look=new T.Vector3(),up=new T.Vector3();
    const reflect=()=>{
      if(!floorMeshes.length)return;
      const w=renderer.domElement.width,h=renderer.domElement.height,rw=Math.max(256,Math.round(w/2)),rh=Math.max(256,Math.round(h/2));
      if(mirrorTarget.width!==rw||mirrorTarget.height!==rh)mirrorTarget.setSize(rw,rh);
      camera.updateMatrixWorld();mirrorCam.copy(camera);
      mirrorCam.position.copy(camera.position);mirrorCam.position.y=-camera.position.y;            // the eye reflected in the floor (y = 0)
      look.set(0,0,-1).applyQuaternion(camera.quaternion);look.y=-look.y;up.set(0,1,0).applyQuaternion(camera.quaternion);up.y=-up.y;
      mirrorCam.up.copy(up);mirrorCam.lookAt(tmp.copy(mirrorCam.position).add(look));mirrorCam.updateMatrixWorld();mirrorCam.updateProjectionMatrix();
      mirrorVP.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse);
      // nothing samples the target it is drawn into, and nothing below the floor is reflected
      for(const m of mats)m.uniforms.mirror.value=blank;
      const hidden=[];scene.traverse(o=>{if(o.visible&&(floorMeshes.includes(o)||o.userData.staarBackdrop)){o.visible=false;hidden.push(o);}});
      const keep=renderer.getRenderTarget();renderer.setRenderTarget(mirrorTarget);renderer.clear();renderer.render(scene,mirrorCam);renderer.setRenderTarget(keep);
      for(const o of hidden)o.visible=true;
      for(const m of mats){m.uniforms.mirror.value=mirrorTarget.texture;m.uniforms.mirrorReady.value=1;}
    };
    exactWalk={navFrame,studio,eye:EYE.clone(),key,sha256:art.sha256,lens,frameTick,pictureCamera:projector,probeReady,relief,headOffset,framing:frame,reflect,mirrorTarget,meshReady:Promise.all([meshReady,visualReady])};
    if(window.STAAR_GUARDIAN_QA===true)window.__staarQaView={camera,controls,studio,eye:EYE.clone(),requestDraw,ready:exactWalk.meshReady}; // B265 QA only: walking-viewpoint checks of placed architecture
    renderer.setPixelRatio(exactRoomPixelRatio(viewWidth,viewHeight));renderer.setSize(viewWidth,viewHeight,false);
    if(worldQaEnabled){ // QA evidence only: the collision surfaces as built, for an independent check of every walked step
      const tris={solid:[],walkable:[]},p=new T.Vector3();studio.updateMatrixWorld(true);
      studio.traverse(m=>{const role=m.userData?.staarCollisionRole;if(!m.isMesh||!tris[role])return;const pos=m.geometry.getAttribute('position'),idx=m.geometry.index;
        for(let i=0;i<(idx?idx.count:pos.count);i++){p.fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(m.matrixWorld);tris[role].push(+p.x.toFixed(4),+p.y.toFixed(4),+p.z.toFixed(4));}});
      report('exact-room-geometry',{room:key,eye:EYE.toArray(),...tris});
    }
    return studio;
  }
  // The room always opens on its artwork. He is placed against the picture's own camera, so he stands in the same place
  // on every screen. When no spot in the picture keeps every control clear (DIGGITSTAAR: the whole frame is controls) he
  // has a standing zone on open floor beside it, and the camera frames him by itself (frameTick). No button is needed.
  function exactRoomGuardianSpot(footprint,height){
    const eye=exactWalk.eye,picture=exactWalk.pictureCamera;
    const found=(spot,inHomeView,yaw)=>{spot.standHeight=height;exactWalk.guardian={inHomeView,yaw};report('exact-room-guardian',{room:exactWalk.key,inHomeView,yaw});return spot;};
    roomOverview={camera:picture,target:new T.Vector3(eye.x,eye.y,eye.z-.01)};
    let spot=roomGuardianSpot(footprint,height);
    if(window.STAAR_GUARDIAN_QA===true)report('exact-room-guardian-try',{room:exactWalk.key,yaw:0,covered:spot?.coveredControls??null,hidden:spot?.hiddenPoints??null,at:spot?[+spot.x.toFixed(2),+spot.z.toFixed(2)]:null});
    if(spot&&!spot.coveredControls&&spot.hiddenPoints<=2)return found(spot,true,0);
    // B268: where the lower part of the picture is all painted controls (Health, STAARSONIC) he stands inside the
    // picture behind them, seen from the hips up like someone behind a counter or a mixing desk, every control still
    // clear, rather than on the dark floor beside the picture. Only his feet, shins and hips may be behind them.
    if(spot&&!spot.coveredControls&&spot.hiddenPoints<=11)return found(spot,true,0);
    for(const yaw of[1.05,-1.05,2.1,-2.1,Math.PI]){
      const aim=eye.clone().add(new T.Vector3(-Math.sin(yaw)*3,0,-Math.cos(yaw)*3));aim.y=1;
      const view=picture.clone();view.position.copy(eye);view.lookAt(aim);view.updateMatrixWorld(true);
      roomOverview={camera:view,target:aim};
      spot=roomGuardianSpot(footprint,height);
      if(spot&&!spot.coveredControls&&spot.hiddenPoints<=2)return found(spot,false,yaw);
    }
    return null;
  }
  function diggitstaar() {
    // B258: rebuilt after the locked DIGGITSTAAR studio artwork: curved holographic panel wall over a white studio, the
    // 4K editor in the centre, the night skyline with the CN Tower through the glass, the gold logo under a glowing
    // ring. Every named control opens its studio tool. No counts are painted: real numbers live in the tools.
    const portrait=innerWidth<innerHeight*.9;
    const glass=(color,opacity,emissive='#000000',intensity=0)=>new T.MeshStandardMaterial({color,transparent:true,opacity,metalness:.2,roughness:.08,emissive,emissiveIntensity:intensity,depthWrite:false});
    const backdrop=m=>{m.userData.staarBackdrop=true;m.material.fog=false;return m;};
    const glow=(color,i=2)=>material(color,.2,.3,color,i);
    // night sky over the lake: violet above, rose and blue at the horizon
    const skyGeo=new T.SphereGeometry(150,32,16),cols=[],sp=skyGeo.getAttribute('position'),top=new T.Color('#1a1048'),mid=new T.Color('#5a3aa8'),low=new T.Color('#e48ad6'),mix=new T.Color();
    for(let i=0;i<sp.count;i++){const h=Math.max(0,sp.getY(i)/150);mix.copy(low).lerp(mid,Math.min(1,h*4));if(h>.25)mix.lerp(top,Math.min(1,(h-.25)*1.6));cols.push(mix.r,mix.g,mix.b);}
    skyGeo.setAttribute('color',new T.Float32BufferAttribute(cols,3));
    backdrop(mesh(skyGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide}),0,0,0));
    backdrop(box(0,-.7,-66,300,.1,96,material('#2a1d63',.7,.08,'#3a2a8a',.4)));
    const lit=[glow('#ffcf8a',1.6),glow('#ff8ad8',1.4),glow('#7fd0ff',1.5),glow('#c7a6ff',1.3)],towerMat=material('#1c1640',.4,.3);
    for(let i=0;i<58;i++){const x=(i-29)*2.7+Math.sin(i*5.1)*.6;if(Math.abs(x-20)<2.2)continue;const h=2.4+((i*37)%17)*.45+(i%6===0?3.6:0),z=-62+Math.sin(i*3.3)*3,w=1.4+(i%3)*.4;
      backdrop(box(x,h/2-.6,z,w,h,1.4,towerMat));for(let y=.2;y<h-.6;y+=.75)backdrop(box(x,y,z+.71,w*.7,.12,.02,lit[(i+Math.round(y))%4]));}
    const concrete=material('#2a2550',.3,.4);
    backdrop(mesh(new T.CylinderGeometry(.34,1.25,23,16),concrete,20,10.9,-45));
    backdrop(mesh(new T.CylinderGeometry(2.1,1.45,.85,24),glow('#b07bff',1.2),20,16,-45));backdrop(mesh(new T.CylinderGeometry(1.75,2.1,.7,24),concrete,20,16.8,-45));
    backdrop(mesh(new T.CylinderGeometry(.6,.72,3.1,12),concrete,20,18.7,-45));backdrop(mesh(new T.CylinderGeometry(.72,.72,.6,16),glow('#ff9ee0',1.4),20,20.4,-45));
    backdrop(mesh(new T.CylinderGeometry(.06,.2,9.6,8),concrete,20,25.4,-45));
    stars();
    // white studio floor with gold rings, a raised glass stage under the panel wall
    cylinder(0,-.25,0,13,.45,material('#eef1f7',.35,.12));for(const r of[4.9,8.6])ring(0,.012,0,r,.03,gold,true);ring(0,.02,0,12.9,.05,chrome,true);
    if(!portrait){box(0,.15,-1.4,19,.3,5.4,material('#f6f8fc',.3,.1));box(0,.31,1.25,19,.02,.06,glow('#8fd0ff',1.4));}
    // curved glass window, chrome ceiling halo with the holographic dome
    for(let i=0;i<=12;i++){const a=-1.25+i*2.5/12,x=Math.sin(a)*14.5,z=-Math.cos(a)*14.5+3;cylinder(x,4.2,z,.09,8.4).rotation.y=a;box(x,4.2,z,.03,8.4,.22,gold).rotation.y=-a;
      if(i<12){const b=a+2.5/24;box(Math.sin(b)*14.5,4.2,-Math.cos(b)*14.5+3,2.95,8.4,.03,glass('#cfe0ff',.06)).rotation.y=-b;}}
    cylinder(0,10.05,-.5,7.3,.2,chrome);
    for(const r of[5.6,6.2,6.8]){ring(0,9.75,-.5,r,.12,chrome,true);ring(0,9.6,-.5,r-.18,.035,gold,true);}
    const halo=material('#ffffff',0,.3,'#e9d7ff',2.4);for(const r of[2.6,3.9,5.2])ring(0,9.92,-.5,r,.08,halo,true);
    mesh(new T.SphereGeometry(2.5,40,20,0,Math.PI*2,0,Math.PI/2.4),glass('#7fc8ff',.22,'#3e8dff',1.6),0,9.85,-.5).rotation.x=Math.PI;
    for(let i=0;i<6;i++)ring(0,9.5-i*.16,-.5,1.1+i*.3,.012,glass('#bfe6ff',.6,'#5cc2ff',1.8),true);
    // clapperboard, gold star and the DIGGITSTAAR wordmark
    const word=(()=>{const c=document.createElement('canvas');c.width=1024;c.height=300;const k=c.getContext('2d');k.textAlign='center';k.textBaseline='middle';
      const g=k.createLinearGradient(0,40,0,200);g.addColorStop(0,'#fff6d8');g.addColorStop(.45,'#e7b95b');g.addColorStop(.55,'#a8762a');g.addColorStop(1,'#ffe3a0');
      k.font='italic 800 150px Georgia,serif';k.lineWidth=10;k.strokeStyle='rgba(40,20,70,.85)';k.strokeText('DIGGITSTAAR',512,118,990);k.fillStyle=g;k.fillText('DIGGITSTAAR',512,118,990);
      k.font='600 58px system-ui,sans-serif';k.fillStyle='#f4f1ff';k.fillText('AI-CONTENT STUDIO',512,240,760);
      const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;return m;})();
    const logoY=portrait?7.8:8.05;
    mesh(new T.PlaneGeometry(5.6,1.64),new T.MeshBasicMaterial({map:word,transparent:true,toneMapped:false,depthWrite:false}),0,logoY,-1.7);
    box(0,logoY+1.05,-1.75,1.1,.62,.12,black);const clap=box(0,logoY+1.45,-1.75,1.1,.16,.12,black);clap.rotation.z=.12;
    for(let i=0;i<5;i++)box(-.42+i*.21,logoY+1.46+i*.026,-1.68,.09,.15,.01,white).rotation.z=.12;
    const star=(x,y,z,R,mat=gold)=>{const s=new T.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?R*.42:R;if(i)s.lineTo(Math.cos(a)*r,Math.sin(a)*r);else s.moveTo(Math.cos(a)*r,Math.sin(a)*r);}s.closePath();
      return mesh(new T.ExtrudeGeometry(s,{depth:R*.16,bevelEnabled:true,bevelSize:R*.03,bevelThickness:R*.03,bevelSegments:2}),mat,x,y,z);};
    star(0,logoY+1.05,-1.66,.24);
    // palms and white tulips
    const frond=material('#2f6b3f',.05,.7);
    const palm=(x,z,h)=>{const g=new T.Group();g.position.set(x,0,z);scene.add(g);mesh(new T.CylinderGeometry(.12,.2,h,10),material('#8a6a45',.1,.8),0,h/2,0,g);
      for(let i=0;i<11;i++){const f=new T.Group();f.position.y=h;f.rotation.set(0,i*Math.PI*2/11,0);g.add(f);
        for(let j=0;j<6;j++){const leaf=sphere(0,-j*j*.035,.35+j*.36,.5,frond,f);leaf.scale.set(.32-j*.035,.05,.42);leaf.rotation.x=.25+j*.12;}}return g;};
    palm(-10.2,-2.5,6.6);palm(10.4,-2.2,6.2);palm(-9.4,4.2,4.4);
    // panels: holographic glass, drawn on a canvas; each named control is a tappable area
    const panel=(x,y,z,w,h,rotY,paint)=>{
      const g=new T.Group();g.position.set(x,y,z);g.rotation.y=rotY;scene.add(g);
      const px=Math.min(250,1024/w),c=document.createElement('canvas');c.width=Math.round(w*px);c.height=Math.round(h*px);const k=c.getContext('2d');
      const fill=k.createLinearGradient(0,0,c.width,c.height);fill.addColorStop(0,'rgba(86,58,170,.82)');fill.addColorStop(.55,'rgba(36,52,138,.86)');fill.addColorStop(1,'rgba(64,38,128,.84)');
      k.fillStyle=fill;k.beginPath();if(k.roundRect)k.roundRect(8,8,c.width-16,c.height-16,30);else k.rect(8,8,c.width-16,c.height-16);k.fill();
      k.shadowColor='#9fd6ff';k.shadowBlur=18;k.lineWidth=6;k.strokeStyle='rgba(176,220,255,.95)';k.stroke();k.shadowBlur=0;
      const u=v=>v*px;paint(k,u,c.width,c.height);
      const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      mesh(new T.BoxGeometry(w,h,.05),glass('#3a2c8a',.35,'#4a6cff',.5),0,0,-.04,g);
      mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,toneMapped:false}),0,0,0,g);
      return g;};
    // a tappable area in panel units (x, y from the panel's top-left)
    const control=(g,w,h,x,y,cw,ch,label,action)=>{
      if(readOnly)return null;
      const m=mesh(new T.PlaneGeometry(cw,ch),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),-w/2+x+cw/2,h/2-y-ch/2,.02,g);
      m.userData={label,action};clickable.push(m);return m;};
    const title=(k,u,text,x,y,size=.2)=>{k.fillStyle='#ffffff';k.font='600 '+u(size)+'px system-ui,sans-serif';k.textAlign='left';k.textBaseline='middle';k.fillText(text,u(x),u(y));};
    const chip=(k,u,x,y,w,h,fillA='rgba(255,255,255,.12)')=>{k.fillStyle=fillA;k.beginPath();if(k.roundRect)k.roundRect(u(x),u(y),u(w),u(h),u(.08));else k.rect(u(x),u(y),u(w),u(h));k.fill();k.lineWidth=u(.012);k.strokeStyle='rgba(190,226,255,.7)';k.stroke();};
    const icon=(k,u,kind,cx,cy,s)=>{k.save();k.translate(u(cx),u(cy));k.strokeStyle='#ffffff';k.fillStyle='#ffffff';k.lineWidth=u(s*.08);k.lineJoin='round';
      const S=u(s);
      if(kind==='play'){k.strokeRect(-S*.55,-S*.4,S*1.1,S*.8);k.beginPath();k.moveTo(-S*.15,-S*.2);k.lineTo(S*.25,0);k.lineTo(-S*.15,S*.2);k.closePath();k.fill();}
      if(kind==='image'){k.strokeRect(-S*.55,-S*.4,S*1.1,S*.8);k.beginPath();k.moveTo(-S*.45,S*.3);k.lineTo(-S*.1,-S*.1);k.lineTo(S*.1,S*.1);k.lineTo(S*.25,-S*.02);k.lineTo(S*.45,S*.3);k.closePath();k.fill();}
      if(kind==='doc'){k.strokeRect(-S*.35,-S*.5,S*.7,S*1);for(let i=0;i<4;i++){k.beginPath();k.moveTo(-S*.2,-S*.28+i*S*.18);k.lineTo(S*.2,-S*.28+i*S*.18);k.stroke();}}
      if(kind==='mic'){k.beginPath();k.ellipse(0,-S*.15,S*.18,S*.3,0,0,Math.PI*2);k.stroke();k.beginPath();k.arc(0,-S*.05,S*.32,0,Math.PI);k.stroke();k.beginPath();k.moveTo(0,S*.27);k.lineTo(0,S*.45);k.stroke();}
      if(kind==='pen'){k.rotate(-.7);k.strokeRect(-S*.1,-S*.5,S*.2,S*.8);k.beginPath();k.moveTo(-S*.1,S*.3);k.lineTo(0,S*.5);k.lineTo(S*.1,S*.3);k.stroke();}
      if(kind==='megaphone'){k.beginPath();k.moveTo(-S*.45,-S*.12);k.lineTo(S*.3,-S*.4);k.lineTo(S*.3,S*.4);k.lineTo(-S*.45,S*.12);k.closePath();k.stroke();k.strokeRect(-S*.55,-S*.12,S*.12,S*.24);}
      if(kind==='mail'){k.strokeRect(-S*.5,-S*.33,S,S*.66);k.beginPath();k.moveTo(-S*.5,-S*.33);k.lineTo(0,S*.08);k.lineTo(S*.5,-S*.33);k.stroke();}
      if(kind==='send'){k.beginPath();k.moveTo(-S*.5,0);k.lineTo(S*.5,-S*.4);k.lineTo(S*.1,S*.45);k.lineTo(0,S*.05);k.closePath();k.stroke();}
      if(kind==='folder'){k.beginPath();k.moveTo(-S*.5,-S*.3);k.lineTo(-S*.15,-S*.3);k.lineTo(-S*.05,-S*.18);k.lineTo(S*.5,-S*.18);k.lineTo(S*.5,S*.35);k.lineTo(-S*.5,S*.35);k.closePath();k.stroke();}
      if(kind==='people'){for(const d of[-.2,.2]){k.beginPath();k.arc(S*d,-S*.15,S*.14,0,Math.PI*2);k.stroke();k.beginPath();k.arc(S*d,S*.35,S*.25,Math.PI,0);k.stroke();}}
      if(kind==='star'){k.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?S*.22:S*.5;k[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}k.closePath();k.fill();}
      if(kind==='home'){k.beginPath();k.moveTo(-S*.5,0);k.lineTo(0,-S*.45);k.lineTo(S*.5,0);k.moveTo(-S*.35,-S*.1);k.lineTo(-S*.35,S*.4);k.lineTo(S*.35,S*.4);k.lineTo(S*.35,-S*.1);k.stroke();}
      if(kind==='list'){for(let i=0;i<3;i++){k.strokeRect(-S*.5,-S*.4+i*S*.3,S*.18,S*.18);k.beginPath();k.moveTo(-S*.2,-S*.31+i*S*.3);k.lineTo(S*.5,-S*.31+i*S*.3);k.stroke();}}
      if(kind==='calendar'){k.strokeRect(-S*.5,-S*.38,S,S*.8);k.beginPath();k.moveTo(-S*.5,-S*.15);k.lineTo(S*.5,-S*.15);k.stroke();for(let r=0;r<2;r++)for(let q=0;q<4;q++)k.fillRect(-S*.38+q*S*.22,-S*.02+r*S*.2,S*.1,S*.1);}
      if(kind==='chart'){for(let i=0;i<4;i++)k.fillRect(-S*.45+i*S*.25,S*.4-S*(.2+i*.18),S*.15,S*(.2+i*.18));}
      if(kind==='check'){k.beginPath();k.arc(0,0,S*.45,0,Math.PI*2);k.stroke();}
      k.restore();};
    const editorPaint=(k,u,W,H,compact)=>{
      // the 4K editor: thumbnails, preview of the night skyline with the CN Tower, transport and a timeline
      k.fillStyle='rgba(8,10,24,.92)';k.fillRect(u(.1),u(.1),W-u(.2),H-u(.2));
      const pv={x:u(compact?.18:.82),y:u(.28),w:W-u(compact?.36:1.02),h:H*(compact?.58:.52)};
      const sky=k.createLinearGradient(0,pv.y,0,pv.y+pv.h);sky.addColorStop(0,'#3b2a8f');sky.addColorStop(.6,'#c46ad8');sky.addColorStop(1,'#1a1240');k.fillStyle=sky;k.fillRect(pv.x,pv.y,pv.w,pv.h);
      for(let i=0;i<34;i++){const bw=pv.w/34,bh=pv.h*(.12+((i*37)%11)/40);k.fillStyle=i%3?'#1b1440':'#2a1e5a';k.fillRect(pv.x+i*bw,pv.y+pv.h*.78-bh,bw*.86,bh);k.fillStyle='#ffd27a';if(i%2)k.fillRect(pv.x+i*bw+bw*.3,pv.y+pv.h*.78-bh*.7,bw*.2,bh*.08);}
      const tx=pv.x+pv.w*.62;k.fillStyle='#2a1e5a';k.fillRect(tx-pv.w*.008,pv.y+pv.h*.12,pv.w*.016,pv.h*.66);k.beginPath();k.ellipse(tx,pv.y+pv.h*.36,pv.w*.03,pv.h*.035,0,0,Math.PI*2);k.fill();k.fillStyle='#ff9ee0';k.fillRect(tx-pv.w*.025,pv.y+pv.h*.36,pv.w*.05,pv.h*.012);
      k.fillStyle='rgba(120,190,255,.35)';k.fillRect(pv.x,pv.y+pv.h*.78,pv.w,pv.h*.22);
      k.fillStyle='#0b0b14';k.fillRect(pv.x+pv.w-u(.38),pv.y+u(.06),u(.3),u(.16));k.fillStyle='#ffffff';k.font='700 '+u(.11)+'px system-ui,sans-serif';k.textAlign='center';k.textBaseline='middle';k.fillText('4K',pv.x+pv.w-u(.23),pv.y+u(.14));
      if(!compact)for(let i=0;i<4;i++){const ty=u(.3)+i*u(.42);k.fillStyle=sky;k.fillRect(u(.2),ty,u(.52),u(.32));k.strokeStyle='rgba(255,255,255,.3)';k.lineWidth=u(.01);k.strokeRect(u(.2),ty,u(.52),u(.32));}
      const ty=pv.y+pv.h+u(.12);k.fillStyle='#ffffff';
      for(const [dx,sz] of[[-.4,.08],[-.2,.08],[0,.1],[.2,.08],[.4,.08]]){k.beginPath();const cx=pv.x+pv.w/2+u(dx);k.moveTo(cx-u(sz)/2,ty-u(sz)/2);k.lineTo(cx+u(sz)/2,ty);k.lineTo(cx-u(sz)/2,ty+u(sz)/2);k.closePath();k.fill();}
      const tl=ty+u(.18);for(let r=0;r<3;r++){k.fillStyle='rgba(255,255,255,.08)';k.fillRect(pv.x,tl+r*u(.14),pv.w,u(.1));
        for(let s=0;s<5;s++){k.fillStyle=['#c26bff','#47b8ff','#ff7ac8'][r];k.fillRect(pv.x+pv.w*(s*.2+(r*.07)%.1),tl+r*u(.14)+u(.01),pv.w*.15,u(.08));}}
      k.fillStyle='#ffffff';k.fillRect(pv.x+pv.w*.44,tl-u(.05),u(.015),u(.48));};
    const AI=[['Generate\nVideo','play','tool:video'],['Generate\nImages','image','tool:images'],['Write\nScripts','doc','tool:scripts'],['Voice &\nNarration','mic','tool:voice'],['Design &\nBrand','pen','tool:brand'],['Campaign\nBuilder','megaphone','tool:campaign']];
    const tileText=(k,u,text,cx,y,size)=>{k.fillStyle='#ffffff';k.font='600 '+u(size)+'px system-ui,sans-serif';k.textAlign='center';k.textBaseline='middle';text.split('\n').forEach((t,i)=>k.fillText(t,u(cx),u(y)+i*u(size)*1.15));};
    if(!portrait){
      // ---- landscape, after the artwork's composition
      camera.fov=54;camera.updateProjectionMatrix();camera.position.set(0,6.0,13.5);controls.target.set(0,3.95,-.6);
      { const w=2.55,h=3.4,g=panel(-6.85,5.75,.35,w,h,.52,(k,u)=>{
          icon(k,u,'mail',.38,.36,.42);title(k,u,'Gmail Connect',.7,.34,.21);chip(k,u,.32,.62,1.9,.26,'rgba(40,160,110,.55)');tileText(k,u,'Label counts · read-only',1.27,.75,.13);
          [['Inbox','mail'],['Client Requests','send'],['Projects & Briefs','folder'],['Collaborations','people'],['Opportunities','star']].forEach(([t,ic],i)=>{chip(k,u,.2,1.04+i*.45,2.15,.38);icon(k,u,ic,.45,1.23+i*.45,.24);title(k,u,t,.72,1.23+i*.45,.16);});});
        control(g,w,h,0,0,w,h,'Gmail Connect','tool:gmail'); }
      { const w=3.55,h=2.95,g=panel(-3.55,5.6,-.75,w,h,.22,(k,u)=>{
          chip(k,u,.22,.16,.42,.34,'rgba(120,160,255,.35)');tileText(k,u,'AI',.43,.34,.18);title(k,u,'AI Content Creation',.78,.33,.22);
          AI.forEach(([t,ic],i)=>{const x=.2+(i%3)*1.08,y=.7+Math.floor(i/3)*1.08;chip(k,u,x,y,.98,.98,'rgba(130,110,255,.28)');icon(k,u,ic,x+.49,y+.32,.36);tileText(k,u,t,x+.49,y+.68,.13);});});
        AI.forEach(([t,,a],i)=>control(g,w,h,.2+(i%3)*1.08,.7+Math.floor(i/3)*1.08,.98,.98,t.replace('\n',' '),a)); }
      { const w=3.45,h=2.95,g=panel(0,5.6,-1.15,w,h,0,(k,u,W,H)=>editorPaint(k,u,W,H,false));
        control(g,w,h,0,0,w,h,'Edit & Animate','tool:editor'); }
      { const w=2.85,h=2.95,g=panel(3.45,5.6,-.8,w,h,-.2,(k,u)=>{
          icon(k,u,'list',.36,.34,.34);title(k,u,'Project Workflow',.66,.34,.21);
          ['Brief & Prep','Content Creation','Edit & Animate','Client Review','Deliver & Archive'].forEach((t,i)=>{chip(k,u,.2,.66+i*.44,2.45,.36,i===2?'rgba(190,140,255,.38)':'rgba(255,255,255,.12)');
            k.fillStyle='rgba(255,255,255,.18)';k.beginPath();k.arc(u(.42),u(.84+i*.44),u(.11),0,Math.PI*2);k.fill();tileText(k,u,String(i+1),.42,.845+i*.44,.12);title(k,u,t,.64,.84+i*.44,.16);});});
        control(g,w,h,0,0,w,h,'Project Workflow','tool:workflow'); }
      { const w=2.7,h=1.62,g=panel(6.75,6.5,.3,w,h,-.5,(k,u)=>{
          icon(k,u,'chart',.34,.3,.3);title(k,u,'Leads & Opportunities',.62,.3,.18);
          ['New Leads','Active Opportunities','Proposals Sent','In Negotiation'].forEach((t,i)=>{chip(k,u,.2,.52+i*.26,2.3,.22);title(k,u,t,.36,.63+i*.26,.13);});});
        control(g,w,h,0,0,w,h,'Leads & Opportunities','tool:leads'); }
      { const w=2.7,h=1.62,g=panel(6.75,4.78,.3,w,h,-.5,(k,u)=>{
          title(k,u,'Tools & Integrations',.3,.28,.18);
          ['Pr','Ae','Ps','Resolve','ChatGPT','Canva','Drive','More'].forEach((t,i)=>{const x=.22+(i%4)*.58,y=.5+Math.floor(i/4)*.55;chip(k,u,x,y,.5,.48,'rgba(10,14,40,.55)');tileText(k,u,t,x+.25,y+.24,t.length>3?.09:.16);});});
        control(g,w,h,0,0,w,h,'Tools & Integrations','tool:integrations'); }
      // the studio nav bar below the panels
      const nav=[['Dashboard','home','tool:dashboard'],['Projects','folder','tool:projects'],['Workload','list','tool:workload'],['Calendar','calendar','tool:calendar'],['Assets','image','tool:assets'],['Analytics','chart','tool:analytics'],['Team','people','tool:team']];
      { const w=8.5,h=.76,g=panel(0,3.72,.95,w,h,0,(k,u)=>{nav.forEach(([t,ic],i)=>{const x=.2+i*1.17;chip(k,u,x,.08,1.07,.6,i===0?'rgba(236,180,90,.55)':'rgba(130,110,255,.3)');icon(k,u,ic,x+.535,.26,.2);tileText(k,u,t,x+.535,.54,.13);});});
        g.rotation.x=-.18;nav.forEach(([t,,a],i)=>control(g,w,h,.2+i*1.17,.08,1.07,.6,t,a)); }
      // the white desk and what sits on it
      const desk=material('#f7f7fa',.2,.12);
      // the console desk: its back edge stands just in front of the Guardian (it may hide his feet, never more)
      const D=5.4,Y=.35;
      box(0,1.0+Y,D,16,.12,1.4,desk);box(0,.5+Y/2,D+.66,16,1+Y,.1,desk);box(0,1.07+Y,D-.68,16,.03,.05,gold);box(0,.06,D+.66,16,.04,.12,glow('#8fd0ff',1.2));
      box(0,1.09+Y,D,3.6,.05,1.05,glass('#2b3a78',.75,'#5d8cff',.9));for(let r=0;r<4;r++)for(let q=0;q<14;q++)box(-1.6+q*.245,1.12+Y,D-.38+r*.25,.2,.03,.19,glass('#dcefff',.9,'#8fc8ff',1.1));
      sphere(2.4,1.13+Y,D+.1,.18,black).scale.set(.75,.45,1.2);star(2.4,1.22+Y,D+.06,.07);
      cylinder(4.35,1.32+Y,D-.1,.22,.5,black);ring(4.35,1.57+Y,D-.1,.22,.018,gold,true);star(4.35,1.36+Y,D-.32,.08);
      cylinder(-3.5,1.12+Y,D-.35,.32,.1,gold);sphere(-3.5,1.62+Y,D-.35,.42,glass('#e8f4ff',.35,'#bfe6ff',.6));star(-3.5,1.62+Y,D-.35,.18);
      cylinder(3.5,1.12+Y,D-.35,.2,.1,gold);mesh(new T.OctahedronGeometry(.42),glass('#ffffff',.45,'#cfe9ff',.8),3.5,1.62+Y,D-.35).scale.set(.8,1.2,.4);
      box(-3.9,1.08+Y,D+.3,.45,.03,.9,black).rotation.y=.25;
      const tablet=new T.Group();tablet.position.set(-5.3,1.5+Y,D-.2);tablet.rotation.set(-.3,.3,0);tablet.scale.setScalar(.8);scene.add(tablet);
      box(0,0,-.04,2.2,1.45,.06,chrome,tablet);
      const tabTex=(()=>{const c=document.createElement('canvas');c.width=640;c.height=420;const k=c.getContext('2d');const g=k.createLinearGradient(0,0,0,420);g.addColorStop(0,'#2a1d6e');g.addColorStop(1,'#c46ad8');k.fillStyle=g;k.fillRect(0,0,640,420);
        k.textAlign='center';k.fillStyle='#f2c46b';k.font='italic 800 66px Georgia,serif';k.fillText('DIGGITSTAAR',320,190,600);k.fillStyle='#ffffff';k.font='500 38px system-ui,sans-serif';k.fillText('Studio Portal',320,250);
        for(let i=0;i<30;i++){const h=20+((i*37)%9)*9;k.fillStyle='#1b1440';k.fillRect(i*22,420-h,18,h);}const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;return m;})();
      const screenMesh=mesh(new T.PlaneGeometry(2.08,1.34),new T.MeshBasicMaterial({map:tabTex,toneMapped:false}),0,0,0,tablet);
      if(!readOnly){screenMesh.userData={label:'DIGGITSTAAR Studio Portal',action:'tool:dashboard'};clickable.push(screenMesh);}
      { const w=1.8,h=.82,g=panel(5.9,1.5+Y,D-.15,w,h,-.38,(k,u)=>{icon(k,u,'check',.9,.22,.22);tileText(k,u,'Visit',.9,.47,.13);tileText(k,u,'DIGGITSTAAR.com',.9,.66,.13);});
        g.rotation.x=-.3;control(g,w,h,0,0,w,h,'Visit DIGGITSTAAR.com','tool:website'); }
      ring(3.3,1.1+Y,D+.4,.32,.03,glow('#7fd0ff',2),true);cylinder(3.3,1.08+Y,D+.4,.28,.02,glass('#8fd4ff',.5,'#49b8ff',1.4));
      for(const [x,z] of[[-6.9,D-.5],[-7.2,D-.1]])for(let i=0;i<5;i++)sphere(x+Math.sin(i*2.4)*.18,1.5+Y+i*.05,z+Math.cos(i*2.4)*.18,.12,white).scale.y=1.4;
    }else{
      // ---- phone: two columns of tiles flank the editor and the Guardian, the rest is in the control bar
      const tile=(text,ic,action,x,y,rot)=>{const w=1.15,h=.86,g=panel(x,y,2,w,h,rot,(k,u)=>{icon(k,u,ic,w/2,.3,.28);tileText(k,u,text,w/2,.6,.12);});control(g,w,h,0,0,w,h,text.replace('\n',' '),action);};
      const column=(i,row)=>({x:(i?1:-1)*2.45,y:[5.25,4.3,3.35,2.4,1.45][row],rot:(i?-1:1)*.18});
      [['Gmail\nConnect','mail','tool:gmail'],...AI.slice(0,4)].forEach(([t,ic,a],r)=>{const c=column(0,r);tile(t,ic,a,c.x,c.y,c.rot);});
      [...AI.slice(4),['Project\nWorkflow','list','tool:workflow'],['Leads &\nOpportunities','chart','tool:leads'],['Tools &\nIntegrations','check','tool:integrations']].forEach(([t,ic,a],r)=>{const c=column(1,r);tile(t,ic,a,c.x,c.y,c.rot);});
      { const w=2.3,h=1.3,g=panel(0,5.95,1,w,h,0,(k,u,W,H)=>editorPaint(k,u,W,H,true));control(g,w,h,0,0,w,h,'Edit & Animate','tool:editor'); }
      if(!readOnly)for(const [label,action] of[['Dashboard','tool:dashboard'],['Projects','tool:projects'],['Workload','tool:workload'],['Calendar','tool:calendar'],['Assets','tool:assets'],
        ['Analytics','tool:analytics'],['Team','tool:team'],['DIGGITSTAAR Studio Portal','tool:dashboard'],['Visit DIGGITSTAAR.com','tool:website']]){const g=new T.Group();g.userData={label,action,barOnly:true};clickable.push(g);}
    }
    const light=new T.PointLight('#b9a3ff',reduced?14:20,18,2);light.position.set(0,5.2,3.5);scene.add(light);
  }
  function studio() {shell();stars();for(const x of[-8.5,8.5]){island(x,5.5,-6,2.2,black);tree(x,-6,material('#c56b15'),5.6,.8);waterfall(x-.3,2.6,-4.5,5.6);}plinth(0,-2.5,3);const g=new T.Group();g.position.set(0,3.5,-2.5);scene.add(g);mesh(new T.TorusGeometry(1.7,.16,12,64,Math.PI),chrome,0,0,0,g);for(const s of[-1,1]){cylinder(s*1.7,-.2,0,.65,.35,chrome,g).rotation.z=Math.PI/2;cylinder(s*1.48,-.2,0,.54,.25,material('#5d2e1b',.05,.65),g).rotation.z=Math.PI/2;ring(s*1.9,-.2,0,.45,.025,amber,false,g).rotation.y=Math.PI/2;}animated.push(t=>{if(!reduced)g.rotation.y=t*Math.PI*2/30;});box(0,.8,2.2,10,.3,2.2);for(let i=0;i<30;i++){const x=-4.7+i*.32;box(x,.98,2.6,.04,.03,.65,black);box(x,1.02,2.6+Math.sin(i)*.25,.12,.08,.15,white);for(let j=0;j<3;j++)cylinder(x,1,1.7+j*.18,.035,.06,j%2?blue:amber);}for(const x of[-3.6,0,3.6]){box(x,1.65,1.4,2.7,1.3,.15,black);for(let i=0;i<20;i++)box(x-1.2+i*.126,1.6,1.49,.035,.1+Math.abs(Math.sin(i*2.1+x))*.8,.02,x===0?amber:blue);}for(const x of[-5.6,5.6]){box(x,1.45,1.3,.9,2.9,.8,black);for(const y of[.7,1.5,2.3]){cylinder(x,y,1.73,.28,.05,gold).rotation.x=Math.PI/2;sphere(x,y,1.79,.12,black).scale.z=.4;}}panel('Music library','conversation:0',-4.5,2.4,-2,amber);panel('AI tools & studio','connections',4.5,2.4,-2);panel('Plan a release','conversation:1',0,.7,4.5,amber,4);}
  const previewBaseline=new Set(scene.children);
  // B259: a room whose approved artwork was supplied is built as that artwork (exact view, created floor); the hub keeps
  // its own build, and without the artwork every room falls back to its preview build. B272: STAAR Work is now one of
  // them, built from its locked picture like the other rooms.
  const exactKey=world==='relationships'&&singles?'relationships-singles':world;
  const exactArt=world!=='hub'&&EXACT_ROOMS[exactKey]?roomArt(exactKey):null;
  if(exactArt)exactRoom(exactArt,EXACT_ROOMS[exactKey],exactKey);
  else ({hub,home,work,creativity:()=>dreams(),wellbeing:health,relationships:()=>singles?singlesLounge():love(),events:village,style:closet,staarverse,staarsonic:studio,diggitstaar})[world]();
  const previewWorldObjects=scene.children.filter(object=>!previewBaseline.has(object));
  // Build 127 walkable interiors show only their locked model: the preview build never shows or takes taps underneath.
  if(lockedInteriorRequired){for(const item of previewWorldObjects)item.visible=false;clickable.length=0;}
  function mountLockedControlTargets(controls) {
    return controls.map(({ node, action, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.dataset.roomTool = action;
      button.style.cssText = 'position:absolute;z-index:3;width:64px;height:48px;min-height:48px;padding:0;transform:translate(-50%,-50%);background:transparent;border:0;touch-action:manipulation';
      button.hidden = true;
      button.addEventListener('click', () => report('select', { action }));
      document.body.append(button);
      return { node, button, point: new T.Vector3() };
    });
  }
  function positionLockedControlTargets() {
    for (const { node, button, point } of lockedControlTargets) {
      node.getWorldPosition(point).project(camera);
      button.hidden = Math.abs(point.x) > .96 || Math.abs(point.y) > .94 || Math.abs(point.z) > 1;
      if (!button.hidden) {
        button.style.left = String((point.x + 1) * 50) + '%';
        button.style.top = String((1 - point.y) * 50) + '%';
      }
    }
  }

  // Local Work material review: preserve pinned geometry, collision and other rooms.
  const workMaterialParameters = {
    'Exterior silver glass': {color:[.4,.5,.61,.38],metalness:0,roughness:.12,alphaMode:'BLEND',extensions:{KHR_materials_transmission:{transmissionFactor:.65}}},
    'Exterior blue glass': {color:[.17,.29,.43,.42],metalness:0,roughness:.14,alphaMode:'BLEND',extensions:{KHR_materials_transmission:{transmissionFactor:.60}}},
    'Marble': {color:[.94,.95,.96,1],metalness:0,roughness:.14,alphaMode:'OPAQUE',baseColorTexture:'procedural:work-marble-veining-v1'}
  };
  function applyLocalWorkMaterials(model){
    const size=512,data=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size,v=y/size;
      const wave=Math.sin(2*Math.PI*(3*u+2*v+.24*Math.sin(2*Math.PI*v)+.12*Math.sin(2*Math.PI*(u-v))));
      const vein=Math.exp(-Math.abs(wave)*24), tone=Math.round(255-65*vein);
      const i=(y*size+x)*4;data[i]=tone;data[i+1]=tone;data[i+2]=Math.min(255,tone+2);data[i+3]=255;
    }
    const texture=new T.DataTexture(data,size,size,T.RGBAFormat);
    texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
    const marble=workMaterialParameters.Marble;
    const stone=new T.MeshStandardMaterial({name:'Marble',color:new T.Color().setRGB(...marble.color.slice(0,3)),metalness:marble.metalness,roughness:marble.roughness,map:texture});
    const glass=new Map();
    // The pinned GLB has seven chrome mullions but no glazing surfaces.
    // Fit six visual-only panes between their measured inner edges.
    const frames=[];
    model.updateMatrixWorld(true);
    const inverse=model.matrixWorld.clone().invert();
    model.traverse(node=>{
      if(!node.isMesh || !/^Window.mullion/i.test(node.name))return;
      const box=new T.Box3().setFromObject(node).applyMatrix4(inverse);
      if(!box.isEmpty())frames.push(box);
    });
    frames.sort((a,b)=>a.min.x-b.min.x);
    if(frames.length===7){
      const cfg=workMaterialParameters['Exterior silver glass'];
      const paneMaterial=new T.MeshPhysicalMaterial({name:'Interior Work architectural glazing',color:new T.Color().setRGB(...cfg.color.slice(0,3)),metalness:0,roughness:cfg.roughness,transparent:true,opacity:cfg.color[3],transmission:cfg.extensions.KHR_materials_transmission.transmissionFactor,ior:1.5,depthWrite:false,side:T.DoubleSide});
      for(let i=0;i<frames.length-1;i++){
        const a=frames[i],b=frames[i+1],left=a.max.x,right=b.min.x,bottom=Math.max(a.min.y,b.min.y),top=Math.min(a.max.y,b.max.y);
        if(right<=left||top<=bottom)continue;
        const pane=new T.Mesh(new T.PlaneGeometry(right-left,top-bottom),paneMaterial);
        pane.name='Work interior glazing '+(i+1);pane.userData.staarCollisionRole='visual_only';pane.userData.staarArchitecturalGlazing=true;
        pane.position.set((left+right)/2,(bottom+top)/2,(a.min.z+a.max.z)/2);model.add(pane);
      }
    }
    model.traverse(node=>{
      if(!node.isMesh)return;
      const replace=material=>{
        if(!material)return material;
        if(material.name==='Ivory polished stone' && /walking.floor|work.surface|architectural.wall/i.test(node.name))return stone;
        if(!['Exterior silver glass','Exterior blue glass'].includes(material.name))return material;
        // These source materials also cover the distant skyline, including the CN Tower.
        // Keep those silhouette meshes opaque; do not erase the locked city composition.
        if(/distant.city.mass|CN.Tower/i.test(node.name))return material;
        if(!glass.has(material.name)){
          const cfg=workMaterialParameters[material.name];
          glass.set(material.name,new T.MeshPhysicalMaterial({name:material.name,color:new T.Color().setRGB(...cfg.color.slice(0,3)),metalness:cfg.metalness,roughness:cfg.roughness,transparent:true,opacity:cfg.color[3],transmission:cfg.extensions.KHR_materials_transmission.transmissionFactor,ior:1.5,depthWrite:false}));
        }
        return glass.get(material.name);
      };
      node.material=Array.isArray(node.material)?node.material.map(replace):replace(node.material);
    });
  }
  // Priority 5: local Work lighting only; the original GLB remains hash-pinned.
  function applyLocalWorkLighting(model){
    const rig=new T.Group();rig.name='Work holographic lighting';rig.userData.staarLightingOnly=true;
    model.add(rig);
    const addLight=(color,intensity,distance,x,y,z)=>{
      const light=new T.PointLight(color,intensity,distance,2);light.position.set(x,y,z);rig.add(light);return light;
    };
    addLight('#fff0d7',24,10,-4,4.6,0);
    addLight('#fff5e6',24,10,4,4.6,0);
    addLight('#bdeaff',10,7,0,3.2,-1);
    const globeRig=new T.Group();globeRig.name='Work holographic globe';globeRig.position.set(0,3.4,0);rig.add(globeRig);
    const globeMaterial=new T.MeshBasicMaterial({color:0x92dfff,transparent:true,opacity:.12,wireframe:true,depthWrite:false,blending:T.AdditiveBlending});
    const globeMesh=new T.Mesh(new T.SphereGeometry(1.05,32,20),globeMaterial);globeRig.add(globeMesh);
    const orbitMaterial=new T.MeshBasicMaterial({color:0xc8efff,transparent:true,opacity:.46,depthWrite:false,blending:T.AdditiveBlending});
    for(let i=0;i<3;i++){
      const orbit=new T.Mesh(new T.TorusGeometry(1.18,.008,6,96),orbitMaterial);
      orbit.rotation.set(Math.PI/2+i*.48,i*.7,0);globeRig.add(orbit);
    }
    rig.traverse(node=>{node.userData.staarLightingOnly=true;node.userData.staarCollisionRole='visual_only';});
    model.traverse(node=>{
      if(!node.isMesh||node.userData.staarLightingOnly)return;
      for(const material of Array.isArray(node.material)?node.material:[node.material]){
        if(!material)continue;
        if(material.name==='Polished chrome')material.envMapIntensity=1.35;
        else if(material.name==='Warm gold')material.envMapIntensity=1.25;
        else if(material.name==='Marble')material.envMapIntensity=.8;
        else if(material.name==='Warm architectural light')material.emissiveIntensity=3.5;
        else if(material.name==='Blue illuminated display trim')material.emissiveIntensity=2.1;
      }
    });
    if(!reduced)animated.push(time=>{globeMesh.rotation.y=time*.12;globeMaterial.opacity=.12+.025*Math.sin(time*1.4);});
  }
  // B256: settles once the room's world file is mounted (walking status decided), failed, or absent.
  let settleWorld=()=>{};
  const worldMounted=new Promise(resolve=>{settleWorld=resolve;});
  function importApprovedWorld() {
    if(world==='hub'||readOnly)return settleWorld();
    if(exactWalk){ // B259: an exact room's created floor
      if(worldQaEnabled){try{worldPhysicsQa=createWorldPhysicsProbe({worldKey:exactWalk.key+'-exact',modelSha256:exactWalk.sha256});}catch{worldPhysicsQa=null;}}
      // the room's recovered architecture is part of the collision world, so walking waits for it (embedded: milliseconds)
      exactWalk.meshReady.then(()=>{enableTaggedWalking(exactWalk.navFrame,null,exactWalk.studio,{keepCamera:true});settleWorld();});
      return;
    }
    const variant=world==='relationships' ? (singles?'singles':'realm') :
      ({home:'residence',work:'command',creativity:'dream',wellbeing:'health',events:'village',style:'closet',staarverse:'universe',staarsonic:'studio',diggitstaar:'workstation'})[world];
    const worldKey=world+'-'+variant;
    const build127World=window.STAAR_BUILD127_WORLD_ASSET?.schema==='staar-build127-world-review-v1' &&
      window.STAAR_BUILD127_WORLD_ASSET?.key===worldKey &&
      window.STAAR_BUILD127_WORLD_ASSET?.internalQaOnly===true &&
      window.STAAR_BUILD127_WORLD_ASSET?.productionApproved===false &&
      window.STAAR_BUILD127_WORLD_ASSET?.build127Review===true
        ? window.STAAR_BUILD127_WORLD_ASSET : null;
    const qaWorld=worldQaEnabled&&window.STAAR_PRIVATE_WORLDS_QA?.[worldKey];
    const workReview=world==='work' && window.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW;
    const asset=lockedInteriorRequired ? window.STAAR_LOCKED_INTERIOR_ASSET : workReview?.internalQaOnly===true&&workReview?.productionApproved===false
      ? workReview
      : build127World??(qaWorld?.internalQaOnly===true&&qaWorld?.productionApproved===false ? qaWorld : window.STAAR_APPROVED_WORLD_ASSETS?.[worldKey]);
    const importFailed = reason => {
      settleWorld(); // the Guardian is placed once the room is decided, mounted or not
      if (signedWorkRoom || lockedInteriorRequired) report('unavailable',{reason:lockedInteriorRequired ? reason.replace(/^work-/, 'interior-') : reason});
      // A locked Build 127 room never falls back to placeholder blockout shapes:
      // show the host's retry and room-tool controls instead.
      else if (build127World) report('unavailable',{reason:reason.replace(/^work-/, 'room-')});
    };
    if(!asset?.glbBase64&&(signedWorkRoom||lockedInteriorRequired)){importFailed('work-asset-missing');return;}
    if(!asset?.glbBase64)return settleWorld();
    setTimeout(()=>settleWorld(),15000); // a file that never finishes parsing must not keep the Guardian away
    if(worldQaEnabled){
      try{worldPhysicsQa=createWorldPhysicsProbe({worldKey:world+'-'+variant,
        modelSha256:asset.modelSha256});}catch{worldPhysicsQa=null;}
    }
    try {
      const raw=atob(asset.glbBase64), bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      offlineGltfLoader().parse(bytes.buffer,'',gltf=>{
        if(!gltf?.scene){importFailed('work-scene-missing');return;}
        if(disposed){disposeModel(gltf.scene);return settleWorld();}
        const model=gltf.scene;
        const nav=gltf?.parser?.json?.extras?.staarNavigationCandidate;
        // Source Build 201/214 collider archives are Z-up (route is XY and
        // 'sliceZ' denotes avatar height). Convert only explicitly tagged GLBs.
        if(nav && (Array.isArray(nav.sliceZ)||Array.isArray(nav.verticalSliceM)))
          model.rotation.x=-Math.PI/2;
        // Update the rotated scene matrix before computing viewer-space bounds.
        // Build 241: the Z-up source transform must be reflected in centering
        // and scale calculations, not only in the rendered scene.
        model.updateMatrixWorld(true);
        const bounds=new T.Box3().setFromObject(model),size=bounds.getSize(new T.Vector3());
        if(!Number.isFinite(size.x+size.y+size.z)||Math.max(size.x,size.y,size.z)<=.01){disposeModel(model);importFailed('work-bounds');return;}
        const scale=Math.min(20/Math.max(size.x,size.z,.1),12/Math.max(size.y,.1),8);
        model.scale.setScalar(scale);
        const centre=bounds.getCenter(new T.Vector3());
        model.position.set(-centre.x*scale,-bounds.min.y*scale,-centre.z*scale);
        worldPhysicsQa?.placement({scale,position:model.position.toArray(),rotationX:model.rotation.x});
        // Build 127 is a locked-design integration candidate, not a founder/device approval receipt.
        if(build127World)document.querySelector('#title').textContent='WORLD · LOCKED DESIGN REVIEW';
        else if(qaWorld)document.querySelector('#title').textContent='WORLD · INTERNAL IPHONE QA';
        // Hide procedural blockouts ONLY if the independently approved full GLB loads.
        for(const item of previewWorldObjects)item.visible=false;
        clickable.length=0;
        importedControls=modelControls(model,world);
        if(lockedInteriorRequired)for(const control of importedControls){
          const width=control.node.userData.staarLabelWidth;
          if(!Number.isFinite(width)||width<.5||width>4)continue;
          const label=text(control.label,0,0,.15,width);
          control.node.add(label);
        }
        if(lockedInteriorRequired&&!readOnly)lockedControlTargets=mountLockedControlTargets(importedControls);
        if(!readOnly)clickable.push(...importedControls.map(control=>control.node));
        if(workReview===asset){applyLocalWorkMaterials(model);applyLocalWorkLighting(model);
          if(!readOnly){
            workControlOverlay=installWorkControlOverlay(model,camera,scene);
            // Keep authored meshes for the two existing actions; add the complete console.
            const overlayControls=modelControls(workControlOverlay.root,world);
            importedControls.push(...overlayControls);clickable.push(...overlayControls.map(c=>c.node));
          }
        }
        scene.add(model);
        modelMotions.push(createModelMotion(model,gltf.animations,{reducedMotion:reduced}));
        // Mobile LODs must load a separately hash-verified collision proxy.
        // If it is missing or cannot parse, never enable free 3D walking.
        const updateWalkStatus=enabled=>{
          if(signedWorkRoom && !enabled){importFailed('work-collision');return;}
          if(lockedInteriorRequired && !enabled){importFailed('work-collision');return;}
          signedWorkReady = signedWorkRoom && enabled;
          lockedInteriorReady = lockedInteriorRequired && enabled;
          startWorkGuardian(enabled);
          addNavigationFallback();
          document.querySelector('#status').textContent=enabled
            ? '3D walking enabled · WASD, arrow keys, or touch controls'
            : '3D world loaded · navigation controls below (walking unavailable)';
          requestDraw();settleWorld();
        };
        if(asset.collisionGlbBase64){
          try{
            const rawProxy=atob(asset.collisionGlbBase64),data=new Uint8Array(rawProxy.length);
            for(let i=0;i<rawProxy.length;i++)data[i]=rawProxy.charCodeAt(i);
            offlineGltfLoader().parse(data.buffer,'',proxy=>{
              if(disposed){if(proxy?.scene)disposeModel(proxy.scene);return;}
              if(!proxy?.scene){updateWalkStatus(false);return;}
              const collisionOnly=proxy.scene;
              collisionOnly.scale.copy(model.scale);
              collisionOnly.rotation.copy(model.rotation);
              collisionOnly.position.copy(model.position);
              collisionOnly.visible=false;scene.add(collisionOnly);
              collisionOnly.updateMatrixWorld(true);
              updateWalkStatus(enableTaggedWalking(model,gltf,collisionOnly));
            },()=>updateWalkStatus(false));
          }catch{updateWalkStatus(false);}
        }else{
          updateWalkStatus(enableTaggedWalking(model,gltf));
        }
        requestDraw();
      },()=>{settleWorld();importFailed('work-glb-parse');});
    }catch{settleWorld();importFailed('work-glb-decode');}
  }
  importApprovedWorld();
  controls.update();controls.saveState();
  // B256: the room's Guardian looks for his spot in the room he will actually stand in. While a world file is being
  // mounted he waits for it, so he is never placed on preview geometry that the mounted world then hides.
  if(roomGuardian && !(world==='work' && window.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW?.internalQaOnly===true)){
    if(world==='work')workGuardianStarted=true;
    worldMounted.then(()=>{if(!disposed)approvedArmoredGuardian();});
  }
  hubLoopReady=true;
  function requestDraw(){if(!frame&&visible&&!disposed)frame=requestAnimationFrame(draw);}
  function draw(now){
    frame=0;if(!visible||disposed)return;
    try {
      // A suspended WKWebView must resume its animation, not teleport to the
      // end. Use the same capped foreground clock for the hub and Guardian.
      const delta=lastFrameAt===null?0:T.MathUtils.clamp((now-lastFrameAt)/1000,0,.1);
      lastFrameAt=now;activeSeconds+=delta;
      modelMotions.forEach(motion=>motion.update(delta,visible));
      worldPhysicsQa?.frame(now);
      walkController?.tick(Math.max(0,Math.min(delta,.075)));
      exactWalk?.frameTick();
      animated.forEach(fn=>fn(activeSeconds));
      if(hubRig){hubRig.update(delta);hubAlignBackdrop();if(!reduced)hubAdaptiveResolution(delta);}else controls.update();
      workControlOverlay?.update();
      if(lockedControlTargets.length){camera.updateMatrixWorld(true);positionLockedControlTargets();}
      const renderStart=guardianDeviceQa ? performance.now() : 0;
      const head=exactWalk?.headOffset?.(activeSeconds);
      if(head){camera.position.add(head);camera.updateMatrixWorld();}
      exactWalk?.reflect();
      if(hubBloom && browserRuntime){
        try { hubBloom.render(delta); }
        catch { hubDropBloom(); renderer.setRenderTarget(null); renderer.render(scene,camera); }
      }else if(hubBloom)hubBloom.render(delta);else renderer.render(scene,camera);
      if(head){camera.position.sub(head);camera.updateMatrixWorld();}
      if(browserRuntime && renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
      if (guardianArrivalPending) {
        guardianArrivalPending = false;
        report('guardian-arrived');
        if(world==='work' && !exactWalk && !reduced && guardianFaceHome?.room && guardianLocomotion?.ready){
          const {guardian,room,legFits,cancelLeg}=guardianFaceHome;
          guardian.rotation.y=room.spot.walkHeading-room.mount.rotation.y;
          const fits=legFits('walk').fits;
          const accepted=fits && guardianLocomotion.setMode('walk');
          if(!accepted)cancelLeg();
          report('guardian-work-movement',{accepted});
        }
      }
      if(guardianDeviceQa){
        guardianDeviceQa.recordFrame(performance.now(),performance.now()-renderStart);
        // Count only post-render body-animation frames, not accepted button commands.
        guardianDeviceQa.recordMotionMode(guardianLocomotion?.snapshot().mode,
          guardianLocomotion?.ready===true);
        guardianNeckPoseQa?.sample(performance.now());
        if(guardianNeckPoseQa)guardianDeviceQa.recordNeckPose(guardianNeckPoseQa.snapshot());
      }
      // A scene is ready only after WebGL has successfully drawn its first frame.
      if(!firstFrameReady && (!signedWorkRoom || signedWorkReady) && (!lockedInteriorRequired || lockedInteriorReady)){
        firstFrameReady=true;
        report('ready',{geometry:true,objects:scene.children.length,walking:signedWorkReady || lockedInteriorReady});
        if(lockedInteriorReady&&!readOnly){
          const point = new T.Vector3();
          camera.updateMatrixWorld(true);
          const controls = importedControls.map(({node,action})=>{
            node.getWorldPosition(point).project(camera);
            return {action,x:(point.x+1)/2,y:(1-point.y)/2};
          });
          report('interior-controls',{controls});
        }
      }
      // Reduce Motion renders on demand; keep drawing only while a gesture or snap is in flight.
      if(!reduced || walkController?.pressedCount() || hubRig?.busy())requestDraw();
    } catch {
      guardianDeviceQa?.failedFrame();
      visible=false;cancelAnimationFrame(frame);frame=0;
      document.querySelector('#reset').hidden=true;
      document.querySelector('#status').textContent='3D rendering failed. Safe world navigation remains available below.';
      addNavigationFallback();report('unavailable',{reason:'webgl-draw'});
    }
  }
  controls.addEventListener('change',requestDraw);requestDraw();
  document.addEventListener('visibilitychange',()=>{visible=!document.hidden&&!disposed;if(!visible)guardianFaceMotion?.mute();lastFrameAt=null;if(!visible)cancelAnimationFrame(frame);frame=0;if(visible)requestDraw();});
  // WKWebView does not always fire window 'resize' when React Native changes the
  // web view's frame, so also watch the canvas box itself.
  addEventListener('resize',()=>applyViewport());
  window.visualViewport?.addEventListener('resize',()=>applyViewport());
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>applyViewport()).observe(canvas);
  if(immersiveHub)hubFrame();
  const raycaster=new T.Raycaster();let down=null;const activePointers=new Set();
  // A tap is one short, still, single-finger touch. A second finger (pinch) cancels it.
  canvas.addEventListener('pointerdown',e=>{activePointers.add(e.pointerId);down=activePointers.size===1?[e.clientX,e.clientY,e.timeStamp||performance.now()]:null;});
  canvas.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);down=null;});
  const portalFocusPosition=new T.Vector3();
  canvas.addEventListener('pointermove',e=>{
    // The immersive hub rig drives head tracking from focus changes instead.
    if(world!=='hub'||immersiveHub||!guardianHeadTracking?.ready||disposed)return;
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    raycaster.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,
      -(e.clientY-r.top)/r.height*2+1),camera);
    const hit=raycaster.intersectObjects(clickable,true)[0];
    let node=hit?.object;
    while(node&&!node.userData?.action)node=node.parent;
    if(typeof node?.userData?.action==='string'&&node.userData.action.startsWith('world:')){
      node.getWorldPosition(portalFocusPosition);
      // The locked hub portals sit behind the camera-facing Guardian.
      // Use their on-screen horizontal/vertical bearing, projected onto the
      // camera-facing focus plane, instead of twisting the neck backwards.
      portalFocusPosition.z=camera.position.z;
      guardianHeadTracking.setTargetWorld(portalFocusPosition);
    }else guardianHeadTracking.clearTarget();
    requestDraw();
  });
  canvas.addEventListener('pointerleave',()=>{guardianHeadTracking?.clearTarget();requestDraw();});
  canvas.addEventListener('pointerup',e=>{activePointers.delete(e.pointerId);const origin=down;down=null;if(immersiveHub||!origin||Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>10||(e.timeStamp||performance.now())-origin[2]>600)return;const r=canvas.getBoundingClientRect();raycaster.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);const hit=raycaster.intersectObjects(clickable,true)[0];if(hit){if(importedControls.length){const control=hitControl(hit.object,importedControls);if(control)report('select',{action:control.action});}else{let n=hit.object;while(n&&!n.userData.action)n=n.parent;if(n)report('select',{action:n.userData.action});}}});
  document.querySelector('#reset').addEventListener('click',()=>{if(hubRig)hubRig.reset();else controls.reset();requestDraw();});
  document.querySelector('#title').textContent=world==='hub'?'STAARWAARDD · PORTAL HUB':(singles?'STAAR Love · Singles':names[ids.indexOf(world)]);
  document.querySelector('#status').textContent=immersiveHub
    ?'Ten portals surround the Guardian. Swipe to turn the ring; tap a portal to enter.'
    :'Drag to explore · pinch or scroll to move closer · tap a labelled control';
  for(const g of clickable){const b=document.createElement('button');b.textContent=g.userData.label;b.addEventListener('click',()=>report('select',{action:g.userData.action}));document.querySelector('#actions').append(b);}
  canvas.addEventListener('webglcontextlost',e=>{worldPhysicsQa?.contextLost();e.preventDefault();visible=false;cancelAnimationFrame(frame);frame=0;document.querySelector('#reset').hidden=true;document.querySelector('#status').textContent='3D rendering stopped. Use the accessible world controls below to continue.';addNavigationFallback();report('unavailable',{reason:'webgl-context-lost'});});
  addEventListener('pagehide',()=>{window.removeEventListener('message',onHostFaceFrame);disposed=true;mountedGuardianFaceSha256=null;visible=false;cancelAnimationFrame(frame);modelMotions.forEach(motion=>motion.dispose());lockedControlTargets.forEach(({button})=>button.remove());walkController?.dispose();guardianFaceMotion?.dispose();guardianNeckPoseQa?.dispose();controls.dispose();hubDropBloom();disposeModel(scene);env?.dispose();renderer.dispose();});
}

