import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const registry=JSON.parse(await readFile(new URL('./local-work-asset-registry.json',import.meta.url),'utf8'));
const modelSha256=registry.architecture.sha256;
const collisionSha256=registry.collision_proxy.sha256;
export async function loadWorkArchitectureReview(env=process.env){
  const signed=env.STAAR_WORK_SIGNED_INTERNAL_REVIEW==='1';
  if(signed && (!env.CM_BUILD_ID || env.EAS_BUILD_PROFILE!=='production' || env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN!=='1' || env.STAAR_INTERNAL_HOME_REVIEW!=='1' || env.STAAR_WINGED_SIGNED_INTERNAL_REVIEW!=='1' || env.STAAR_PRIVATE_DEVICE_QA_BUILD==='1'))throw Error('Work signed review requires dedicated Codemagic internal lane');
  if(signed && !Array.from({length:10},(_,i)=>registry['priority_'+(i+1)]?.status==='CERTIFIED').every(Boolean))throw Error('Work local acceptance missing');
  if(signed && (!env.STAAR_LOCAL_WORK_ARCHITECTURE_GLB || !env.STAAR_LOCAL_WORK_COLLISION_GLB))throw Error('Both Work assets required for signed review');
  if(!env.STAAR_LOCAL_WORK_ARCHITECTURE_GLB && !env.STAAR_LOCAL_WORK_COLLISION_GLB)return null;
  if(!signed&&(env.CI||env.EAS_BUILD_PROFILE||env.CM_BUILD_ID||env.STAAR_PRIVATE_DEVICE_QA_BUILD||env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN))throw Error('Work architecture review is local only');
  async function checked(file,size,sha){
    if(!file)throw Error('Both Work architecture and collision assets are required');
    const b=await readFile(file);
    if(b.length!==size||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||createHash('sha256').update(b).digest('hex')!==sha)throw Error('Work architecture asset integrity failed');
    return b.toString('base64');
  }
  return {signedInternalReview:signed,internalQaOnly:true,productionApproved:false,modelSha256,collisionSha256,glbBase64:await checked(env.STAAR_LOCAL_WORK_ARCHITECTURE_GLB,registry.architecture.bytes,modelSha256),collisionGlbBase64:await checked(env.STAAR_LOCAL_WORK_COLLISION_GLB,registry.collision_proxy.bytes,collisionSha256)};
}
