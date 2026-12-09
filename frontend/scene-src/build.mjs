import { build } from 'esbuild';
import {loadWorkArchitectureReview} from './local-work-architecture-review.mjs';
import {LOCKED_INTERIOR_REVIEW_KEYS, loadLockedInteriorReview} from './locked-interior-review.mjs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadApprovedArmoredGuardianAsset } from './approved-guardian-asset.mjs';
import { loadApprovedProductionWorldAssets } from './approved-world-assets.mjs';
import { loadInternalGuardianQaAsset, isInternalGuardianQaBuild } from './internal-guardian-qa.mjs';
import {loadPrivateWingedGuardian} from './private-winged-guardian.mjs';
import {loadInternalTenWorldQaAssets, isWorldQaBuild} from './internal-ten-world-qa.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const workArchitectureReview=await loadWorkArchitectureReview(process.env);
const signedWork=workArchitectureReview?.signedInternalReview===true;
const nativeBuild127=signedWork && process.env.EXPO_PUBLIC_BUILD127_LOCKED_REVIEW==='1';
const lockedInteriorReview=nativeBuild127 ? await loadLockedInteriorReview(root) : null;
// The native review stages B255 separately through Expo Asset.
const localWingedGuardian=nativeBuild127 ? null : await loadPrivateWingedGuardian(process.env,root);
const approvedGuardian=await loadApprovedArmoredGuardianAsset(root);
const internalTestFlightGuardian = process.env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN === '1';
const guardianData=approvedGuardian ? JSON.stringify(approvedGuardian) : 'null';
// The private 3D review model is loaded only inside an explicitly flagged
// physical-iPhone preview; production never receives its private base64 bytes.
// Only explicit private-device QA builds may embed private model bytes.
const privateQaBuild = process.env.STAAR_PRIVATE_DEVICE_QA_BUILD === '1';
// Both public profile flags and EAS's internal build profile must match.
// A stale shell environment must never turn private files into a release bundle.
if (privateQaBuild && (!isInternalGuardianQaBuild() || !isWorldQaBuild())) {
  throw new Error('Private 3D QA mode requires the exact registered-iPhone preview profile');
}
// Even with the private QA switch off, refuse accidentally staged private files
// from any production source checkout rather than trusting the bundler to omit them.
if (process.env.EAS_BUILD_PROFILE === 'production' && !internalTestFlightGuardian) {
  await loadInternalGuardianQaAsset(root);
  await loadInternalTenWorldQaAssets(root);
}
const privateGuardianQa = !nativeBuild127 && (privateQaBuild || internalTestFlightGuardian) ? await loadInternalGuardianQaAsset(root) : null;
const internalHomeReview = (privateQaBuild || internalTestFlightGuardian) && Boolean(privateGuardianQa) && process.env.STAAR_INTERNAL_HOME_REVIEW === '1';
const privateGuardianData = privateGuardianQa ? JSON.stringify(privateGuardianQa) : 'null';
const privateWorlds = privateQaBuild ? await loadInternalTenWorldQaAssets(root) : null;
const privateWorldsData = privateWorlds ? JSON.stringify(privateWorlds) : 'null';
if (!privateQaBuild && (privateGuardianQa || privateWorlds || internalHomeReview) && !internalTestFlightGuardian) {
  throw new Error('Private QA data must not enter production runtime');
}
const approvedWorlds=await loadApprovedProductionWorldAssets(root);
const worldData=approvedWorlds ? JSON.stringify(approvedWorlds) : 'null';
// Hub artwork (see hub-art/README.md): the ten approved portal illustrations as
// transparent WebP cards, plus the Toronto skyline backdrop. The page's CSP only
// allows data: images, so they are inlined. A missing card falls back to a
// procedural chrome portal; a missing backdrop falls back to the procedural city.
const portalArtIds=['home','work','creativity','wellbeing','relationships','events','style','staarverse','staarsonic','diggitstaar'];
const portalArt={};
for(const id of portalArtIds){
  try{portalArt[id]='data:image/webp;base64,'+(await readFile(path.join(root,'hub-art',id+'.webp'))).toString('base64');}
  catch{/* optional card */}
}
const portalArtData=Object.keys(portalArt).length?JSON.stringify(portalArt):'null';
// Backdrop: the locked homepage's cosmic sky (moon, galaxy, starfield) over the
// night Toronto skyline. worlds.js pins its waterline with HUB_SKYLINE.
let hubSkyline=null;
try{hubSkyline='data:image/webp;base64,'+(await readFile(path.join(root,'hub-art','cosmic-skyline.webp'))).toString('base64');}
catch{/* optional backdrop */}
const hubSkylineData=JSON.stringify(hubSkyline);
const result=await build({entryPoints:[path.join(root,'worlds.js')],bundle:true,minify:true,format:'iife',target:'es2020',write:false,legalComments:'inline',loader:{'.glb':'base64'}}); // B262: room meshes ship inside the scene, no network
const code=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=3"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;"><title>STAARWARDD 3D environment</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#030713;color:#edf4ff;font-family:system-ui,sans-serif}canvas{display:block;width:100%;height:100%;touch-action:none}header{position:absolute;inset:16px 16px auto;pointer-events:none;text-shadow:0 2px 8px #000;display:flex;justify-content:space-between;gap:12px}#title{font-size:13px;letter-spacing:2px}button{background:#111923e8;color:#f2f5fb;border:1px solid #9ba7b7;padding:10px 13px;border-radius:10px;min-height:44px;cursor:pointer}header button{pointer-events:auto}footer{position:absolute;bottom:12px;left:12px;right:12px;font-size:10px;line-height:18px;text-shadow:0 1px 5px #000;pointer-events:none}#actions{display:flex;gap:8px;overflow-x:auto;pointer-events:auto;padding-top:6px}#actions button{white-space:nowrap;font-size:11px}button:focus-visible{outline:3px solid #69d7ff;outline-offset:2px}@media (max-height:320px){body:not([data-room-layout]) footer,body:not([data-room-layout]) #title,body:not([data-room-layout]) [role="group"]{display:none!important}body:not([data-room-layout]) header{inset:8px 8px auto;justify-content:flex-end}}</style></head><body><canvas aria-label="Navigable three-dimensional portal environment"></canvas><header><span id="title">STAARWARDD</span><button id="reset" aria-label="Reset 3D camera">Reset view</button></header><footer><span id="status" role="status">Preparing 3D environment…</span><nav id="actions" aria-label="World controls"></nav></footer><script>window.STAAR_APPROVED_WORLD_ASSETS=${worldData};/*STAAR_PROTECTED_SCENE_START*/window.STAAR_APPROVED_GUARDIAN_MODEL=${guardianData};window.STAAR_LOCAL_WINGED_GUARDIAN_QA=${JSON.stringify(localWingedGuardian)};window.STAAR_PRIVATE_GUARDIAN_QA_MODEL=${privateGuardianData};window.STAAR_INTERNAL_HOME_REVIEW=${internalHomeReview};window.STAAR_PRIVATE_DEVICE_QA_BUILD=${privateQaBuild};window.STAAR_PRIVATE_WORLDS_QA=${privateWorldsData};window.STAAR_BUILD127_WORLD_ASSET=null;window.STAAR_BUILD127_GUARDIAN=null;/*STAAR_PROTECTED_SCENE_END*/window.STAAR_PORTAL_ARTWORK=${portalArtData};window.STAAR_HUB_SKYLINE=${hubSkylineData};</script><script>/*STAAR_WORLD_CONFIG*/</script><script>${code}</script></body></html>`;
if(workArchitectureReview&&!signedWork){
  const out=path.join(root,'../generated/local-work-architecture-review.html');
  await mkdir(path.dirname(out),{recursive:true});
  await writeFile(out,html.replace('/*STAAR_WORLD_CONFIG*/',()=> 'window.STAAR_WORLD="work";window.STAAR_VARIANT="realm";window.STAAR_SCENE_SESSION="local-work-architecture-review";window.STAAR_GUARDIAN_QA=true;window.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW='+JSON.stringify(workArchitectureReview)+';'),{mode:0o600});
  console.log('Local Work architecture review generated; no release runtime changed.');
} else if(localWingedGuardian?.localOnly){
  const out=path.join(root,'../generated/local-guardian-winged-qa.html');
  await mkdir(path.dirname(out),{recursive:true});
  await writeFile(out,html.replace('/*STAAR_WORLD_CONFIG*/','window.STAAR_GUARDIAN_QA=true;window.STAAR_SCENE_SESSION="guardian-local-winged-fit";'));
  // B255: the same private local QA page for each of the eleven locked rooms (ten portal worlds + Singles Lounge).
  // B259/B260: exact rooms need their artwork. The nine public room masters come from the app's own locked assets and
  // the owner-approved DIGGITSTAAR studio master from a private local path (STAAR_LOCAL_DIGGITSTAAR_MASTER, never a
  // repository file: owner decision, main 0a0ca51). Without it the DIGGITSTAAR QA page has no picture. The scene itself
  // hashes whatever it is given.
  const artFor=async(room,file)=>{
    const bytes=await readFile(file),png=bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    return 'window.STAAR_ROOM_ART='+JSON.stringify({room,dataUrl:'data:image/'+(png?'png':'jpeg')+';base64,'+bytes.toString('base64')})+';';
  };
  const locked=name=>path.join(root,'../assets/images/staarwardd/locked/'+name+'.png');
  const masters={home:'home',creativity:'creativity',wellbeing:'wellbeing',relationships:'love','relationships-singles':'love-singles',events:'events',style:'style',staarverse:'staarverse',staarsonic:'staarsonic',work:'work'};
  for(const [world,variant] of [['home'],['work'],['creativity'],['wellbeing'],['relationships','realm'],['relationships','singles'],['events'],['style'],['staarverse'],['staarsonic'],['diggitstaar']]){
    const key=world+(variant==='singles'?'-singles':''),room=world==='relationships'&&variant==='singles'?'relationships-singles':world;
    const art=masters[room]?await artFor(room,locked(masters[room])):room==='diggitstaar'&&process.env.STAAR_LOCAL_DIGGITSTAAR_MASTER?await artFor(room,path.resolve(process.env.STAAR_LOCAL_DIGGITSTAAR_MASTER)):'';
    await writeFile(path.join(root,'../generated/local-guardian-winged-qa-'+key+'.html'),html.replace('/*STAAR_WORLD_CONFIG*/',()=>
      'window.STAAR_GUARDIAN_QA=true;window.STAAR_WORLD='+JSON.stringify(world)+';window.STAAR_VARIANT='+JSON.stringify(variant||'realm')+';window.STAAR_SCENE_SESSION="guardian-local-'+key+'";'+art));
  }
  console.log('Private local winged QA scenes built (hub + 11 rooms); normal runtime unchanged.');
} else {
const generated=path.join(root,'../generated');await mkdir(generated,{recursive:true});
await writeFile(path.join(generated,'world-runtime.ts'),`// Generated by scene-src/build.mjs.\nconst html=${JSON.stringify(html)};\nexport const hasSignedWorkReview=${signedWork};\nconst signedWorkAsset=${JSON.stringify(signedWork?workArchitectureReview:null)};\nconst lockedInteriorAssets: Record<string,{modelSha256:string;glbBase64:string}> | null = ${JSON.stringify(lockedInteriorReview)};\nconst lockedInteriorKeys: Record<string,string> = ${JSON.stringify(LOCKED_INTERIOR_REVIEW_KEYS)};\nexport const hasNativeLockedInteriorReview=(world:string)=>${nativeBuild127} && Object.prototype.hasOwnProperty.call(lockedInteriorKeys,world);\nfunction publicSceneHtml(source:string){const start='/*STAAR_PROTECTED_SCENE_START*/';const end='/*STAAR_PROTECTED_SCENE_END*/';const left=source.indexOf(start),right=source.indexOf(end,left+start.length);if(left<0||right<left)throw new Error('Missing scene asset boundary');return source.slice(0,left)+source.slice(right+end.length);}
export function worldSceneHtml(world:string,variant:'realm'|'singles'='realm',session:string='',qaMode:boolean=false,worldQaMode:boolean=false,guardianPresentation:boolean=false,reduceGuardianMotion:boolean=false,readOnly:boolean=false,roomArt:string='',build127World:unknown=null,build127Guardian:unknown=null,nativeSignedWork=false,nativeLockedInterior=false){if(session&&!/^[A-Za-z0-9:_-]{1,128}$/.test(session))throw new Error('Invalid scene session');const allowed=['hub','home','work','creativity','wellbeing','relationships','events','style','staarverse','staarsonic','diggitstaar'];if(!allowed.includes(world))throw new Error('Unknown world');if(roomArt&&!/^data:image\\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(roomArt))throw new Error('Invalid room picture');const source = readOnly ? publicSceneHtml(html) : html;const lockedKey=lockedInteriorKeys[world];const requireInterior=nativeLockedInterior&&hasNativeLockedInteriorReview(world);const config='window.STAAR_REQUIRE_LOCKED_INTERIOR='+requireInterior+';window.STAAR_LOCKED_INTERIOR_ASSET='+JSON.stringify(requireInterior?lockedInteriorAssets?.[lockedKey]??null:null)+';'+ 'window.STAAR_LOCAL_WORK_ARCHITECTURE_REVIEW='+JSON.stringify(nativeSignedWork&&world==='work'?signedWorkAsset:null)+';window.STAAR_BUILD127_WORLD_ASSET='+JSON.stringify(build127World)+';window.STAAR_BUILD127_GUARDIAN='+JSON.stringify(readOnly?null:build127Guardian)+';window.STAAR_SCENE_READ_ONLY='+JSON.stringify(readOnly===true)+';window.STAAR_WORLD='+JSON.stringify(world)+';window.STAAR_VARIANT='+JSON.stringify(world==='relationships'&&variant==='singles'?'singles':'realm')+';window.STAAR_SCENE_SESSION='+JSON.stringify(session)+';window.STAAR_GUARDIAN_QA='+JSON.stringify(qaMode===true)+';window.STAAR_WORLD_COLLISION_QA='+JSON.stringify(worldQaMode===true)+';window.STAAR_GUARDIAN_PRESENTATION='+JSON.stringify(world==='hub'&&guardianPresentation===true)+';window.STAAR_REDUCE_GUARDIAN_MOTION='+JSON.stringify(reduceGuardianMotion===true)+';'+(roomArt?'window.STAAR_ROOM_APP_CHROME=true;window.STAAR_ROOM_ART='+JSON.stringify({room:world==='relationships'&&variant==='singles'?'relationships-singles':world,dataUrl:roomArt})+';':'');return source.replace('/*STAAR_WORLD_CONFIG*/',()=>config);}\n`);
await writeFile(path.join(root,'../public/world-runtime.html'),(signedWork||localWingedGuardian||privateGuardianQa||privateWorlds||approvedGuardian)?html.replace(/\/\*STAAR_PROTECTED_SCENE_START\*\/[\s\S]*?\/\*STAAR_PROTECTED_SCENE_END\*\//,''):html);
const threeLicense=await readFile(path.join(root,'node_modules/three/LICENSE')).catch(()=>readFile(path.join(root,'../node_modules/three/LICENSE')));
await writeFile(path.join(generated,'THREE-LICENSE.txt'),threeLicense);
console.log('Offline 3D runtime built:',Math.round(Buffer.byteLength(html)/1024),'KiB');

}
