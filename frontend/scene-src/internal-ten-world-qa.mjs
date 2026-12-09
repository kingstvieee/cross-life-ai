/**
 * STAAR Hub ten-world private TestFlight QA only.
 * Owner authorized these candidate worlds for testing. This does NOT validate
 * commercial release, final art/rights, Apple signing, or physical collisions.
 */
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
export const TEN_WORLD_SHA=Object.freeze({
 'relationships-realm':'8541fb3c7d611629b81ee1ba32c9ea578819ff90fc00fa3032a03588590f2fd4',
 'style-closet':'4d7a967532fd3effaea1074c1b370584a7a1334fca7978901303514c63a0b15f',
 'events-village':'56ca2a915e3ec92a367e8483237cec48633e00f0158751c108c4cfbe5847bdd7',
 'work-command':'faedc9bbca605a432a31dd4f78e47120a6fb89e2747e72dbc0b56e153cf7e94b',
 'wellbeing-health':'aa9648c1b65e0d919808ed81ac5522d2421fc56d703a2b9d0b4880f05aff96db',
 'staarverse-universe':'0b81698d02718f5d72a6a8ef811d9f72d0c21f5f644eb6f82bd277a91c77ebdf',
 'home-residence':'d92331d7d14aa76b41b524c1236a3589a6a654920e1ce02a90df575e6f65ad60',
 'staarsonic-studio':'a957fbe433e0a180178007c9bf4375905decc9d39405a6fefef6dc8b0804d7af',
 'relationships-singles':'03f3040ec1d97c2c9206a56d99220083081e5a3d75da0669234ea35f7ff45a3a',
 'creativity-dream':'0524f57a726deb9deb702a332680a13b23bae2a5f85101ce8957b494bfcda11b'
});
/** B257: an independently validated walk proxy may accompany a pinned world instead of promoting the world's own
 * unverified floor ('walkable_candidate') to walkable. It is never used unless its exact bytes are pinned here
 * after validation (validate_walk_proxy.py), and it must name the pinned world it was built from. Empty = none yet. */
export const TEN_WORLD_WALK_PROXY_SHA=Object.freeze({});
export function inspectWalkProxyBytes(bytes,key,{pins=TEN_WORLD_WALK_PROXY_SHA}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<100||bytes.length>2_000_000)throw Error('private_walk_proxy_invalid_size_'+key);
 if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('private_walk_proxy_invalid_header_'+key);
 const len=bytes.readUInt32LE(12);
 if(len<50||len%4||len+28>bytes.length||bytes.toString('ascii',16,20)!=='JSON')throw Error('private_walk_proxy_invalid_json_'+key);
 let gltf;try{gltf=JSON.parse(bytes.toString('utf8',20,20+len))}catch{throw Error('private_walk_proxy_invalid_json_'+key)}
 const tags=gltf?.extras;
 if(gltf?.asset?.version!=='2.0'||tags?.schema!=='staar-private-walk-proxy-v1'||tags.worldKey!==key||
    tags.sourceWorldSha256!==TEN_WORLD_SHA[key]||tags.deviceCertified!==false||tags.worldFinalApproved!==false)
   throw Error('private_walk_proxy_unmatched_source_'+key);
 const roles=(gltf.nodes??[]).filter(n=>Number.isInteger(n.mesh)).map(n=>n?.extras?.staarCollisionRole);
 if(!roles.length||roles.some(r=>r!=='solid'&&r!=='walkable')||!roles.includes('walkable')||!roles.includes('solid'))
   throw Error('private_walk_proxy_roles_'+key);
 if((gltf.images??[]).length||(gltf.buffers??[]).some(x=>x.uri))throw Error('private_walk_proxy_external_assets_'+key);
 const sha=crypto.createHash('sha256').update(bytes).digest('hex');
 if(pins[key]!==sha)throw Error('private_walk_proxy_unpinned_'+key);
 return sha;
}
export function isWorldQaBuild(env=process.env){
 return env.EAS_BUILD_PROFILE==='preview' && env.STAAR_IPHONE_ONLY_QA==='1' &&
   env.EXPO_PUBLIC_WORLD_COLLISION_QA==='1' && env.EXPO_PUBLIC_GUARDIAN_DEVICE_QA==='1';
}
export function inspectWorldQaBytes(bytes,key){
 if(!Buffer.isBuffer(bytes)||bytes.length<100||bytes.length>2_000_000)throw Error('private_world_invalid_size_'+key);
 if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('private_world_invalid_header_'+key);
 const len=bytes.readUInt32LE(12);
 if(len<50||len%4||len+28>bytes.length||bytes.toString('ascii',16,20)!=='JSON')throw Error('private_world_invalid_json_'+key);
 let gltf;try{gltf=JSON.parse(bytes.toString('utf8',20,20+len))}catch{throw Error('private_world_invalid_json_'+key)}
 if(gltf?.asset?.version!=='2.0'||!gltf.meshes?.length||!gltf.extras?.staarNavigationCandidate)
   throw Error('private_world_navigation_missing_'+key);
 if((gltf.images??[]).some(x=>x.uri&&!x.uri.startsWith('data:'))||
    (gltf.buffers??[]).some(x=>x.uri&&!x.uri.startsWith('data:')))
   throw Error('private_world_external_assets_'+key);
 const sha=crypto.createHash('sha256').update(bytes).digest('hex');
 if(sha!==TEN_WORLD_SHA[key])throw Error('private_world_hash_changed_'+key);
 return sha;
}
export async function loadInternalTenWorldQaAssets(root,{env=process.env}={}){
 const dirname=path.join(root,'assets','private-world-qa');
 if(!isWorldQaBuild(env)){
   if(env.EAS_BUILD_PROFILE==='production'){
     try{const files=await fs.readdir(dirname);if(files.some(x=>x.endsWith('.glb')))throw Error('private_world_files_present_in_production')}
     catch(e){if(e.code!=='ENOENT')throw e}
   }
   return null;
 }
 const worlds={};
 for(const key of Object.keys(TEN_WORLD_SHA)){
   const file=path.join(dirname,key+'.glb');
   let data;try{data=await fs.readFile(file)}catch(e){throw Error('private_world_missing_'+key+':'+e.code)}
   const sha=inspectWorldQaBytes(data,key);
   worlds[key]={modelSha256:sha,glbBase64:data.toString('base64'),
     internalQaOnly:true,productionApproved:false};
   // optional walk proxy: absent is fine (walking stays off for unverified floors); present but unpinned fails the build
   let proxy=null;try{proxy=await fs.readFile(path.join(dirname,key+'.walk-proxy.glb'))}catch(e){if(e.code!=='ENOENT')throw e}
   if(proxy){worlds[key].walkProxySha256=inspectWalkProxyBytes(proxy,key);worlds[key].collisionGlbBase64=proxy.toString('base64');}
 }
 return Object.freeze(worlds);
}
