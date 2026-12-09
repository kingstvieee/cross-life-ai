// Private Guardian fit study. This is not a release asset receipt.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const WINGED_SHA='4a06b9a96e0ea6068394b9ccb1a2c74d61c455a94ddd201a935268309d4c961f';
const DONOR_SHA='057099cac71e04d6e1282b23fb52c9d593b8c1a4e055309254ca1f5609a42134';
// B254: the Build 243 face already retargeted onto the winged body offline (landmark fit, crown seated,
// collar fitted, face wound outward, B229 black titanium + gold finish lock, foot contact + root motion).
// One file, so the speech rig hash is the real SHA-256 of the exact bytes the scene renders.
export const PRIVATE_B254_WINGED_PREFITTED_SHA256='65e8ec7cc939a36871e8b2186aba778c6bc821c2d09f1497c693b96752a31ed5';
// B255 = B254 + the Guardian_Land airborne-drift fix and the walk-start right-foot snap fix (same face, finish
// lock, nape and foot contact).
export const PRIVATE_B255_WINGED_PREFITTED_SHA256='15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa';
export const PRIVATE_WINGED_PREFITTED_SHA256S=Object.freeze([PRIVATE_B255_WINGED_PREFITTED_SHA256,PRIVATE_B254_WINGED_PREFITTED_SHA256]);
// 2026-12-07 Guardian v2 (pearl white + polished gold, glowing maple-leaf emblem, no wings, no visemes yet).
// LOCAL QA ONLY: never accepted by the internal TestFlight path, CI, or production. Not owner-approved.
export const LOCAL_V2_PEARL_GOLD_QA_SHA256='d57d05c0bef7322a4e2fa786664d8a9c8ab0161985039d42aa02ecccf254f491';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function loadPrivateWingedGuardian(env=process.env,root){
  const internal = env.STAAR_WINGED_SIGNED_INTERNAL_REVIEW === '1';
  const localPath = env.STAAR_LOCAL_WINGED_GUARDIAN_QA_GLB;
  if(!internal && !localPath)return null;
  if(internal && (env.EAS_BUILD_PROFILE !== 'production' || env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN !== '1' ||
      env.STAAR_INTERNAL_HOME_REVIEW !== '1' || env.STAAR_PRIVATE_DEVICE_QA_BUILD === '1' || localPath || !root)){
    throw Error('The winged signed review requires the dedicated internal TestFlight build profile.');
  }
  if(!internal && (env.EAS_BUILD_PROFILE || env.CI || env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN || env.STAAR_PRIVATE_DEVICE_QA_BUILD)){
    throw Error('The winged Guardian fit test may only be bundled for local QA.');
  }
  const dir=internal?path.join(root,'assets','private-guardian-qa'):null;
  const bodyFile=internal?path.join(dir,'guardian-winged-review.glb'):localPath;
  const winged=await readFile(bodyFile);
  const common={schema:'staar-winged-fit-v1', localOnly:!internal,
    sourceImageSha256:'d7f18158a91778a7f3ce97c7326b1c75afefdc792c77ab02c4fead0e3ffa659c',
    internalQaOnly:true, productionApproved:false, physicalIphoneCertified:false};
  const bodySha=digest(winged);
  if(!internal && bodySha===LOCAL_V2_PEARL_GOLD_QA_SHA256){
    return {...common, prefittedFace:true, wingless:true, rigHashKind:'file-sha256', rigModelSha256:bodySha,
      designStudy:'guardian-v2-pearl-gold', glbBase64:winged.toString('base64')};
  }
  if(PRIVATE_WINGED_PREFITTED_SHA256S.includes(bodySha)){
    // No donor and no runtime fitting: the verified offline fit is baked into the file.
    return {...common, prefittedFace:true, rigHashKind:'file-sha256', rigModelSha256:bodySha,
      glbBase64:winged.toString('base64')};
  }
  const faceFile=internal?path.join(dir,'guardian-b250-iphone-qa.glb'):env.STAAR_LOCAL_GUARDIAN_FACE_QA_GLB;
  if(!faceFile)throw Error('Winged QA requires the exact face donor.');
  const donor=await readFile(faceFile);
  if(bodySha!==WINGED_SHA || digest(donor)!==DONOR_SHA)throw Error('Unexpected local Guardian QA asset.');
  return {
    ...common, prefittedFace:false, rigHashKind:'composite-two-file',
    rigModelSha256:digest('staar-local-winged-fit-v1:'+WINGED_SHA+':'+DONOR_SHA),
    glbBase64:winged.toString('base64'), faceGlbBase64:internal?undefined:donor.toString('base64'),
  };
}
