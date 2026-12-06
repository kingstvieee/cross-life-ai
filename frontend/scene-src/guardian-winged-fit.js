import {Box3, Group, Matrix4, Quaternion, Vector3} from 'three';
import {FACE_TARGETS} from './guardian-face-motion.js';
import {inspectGuardianRigIntegrity} from './guardian-rig-integrity.js';

// Donor face rest bounds (world, donor units) -> verified fit into the winged world (metres).
export const VERIFIED_DONOR_FITS=Object.freeze([Object.freeze({
  id:'b228-lineage-face-on-winged-4a06b9a9',
  faceMin:[-0.33809,2.555,-0.34146], faceMax:[0.33809,3.405,0.43346],
  scale:0.321307926580521, translation:[-0.00020748982,0.7560441754360198,0.06108642233855728],
  source:'B253/B254 landmark fit (eye-to-lip 0.3253, pupil distance 0.3173), crown seated, midline on skeleton',
})]);
export function verifiedDonorFit(bounds,tolerance=.002){
  for(const f of VERIFIED_DONOR_FITS){
    const ok=[0,1,2].every(i=>Math.abs(bounds.min.getComponent(i)-f.faceMin[i])<=tolerance &&
      Math.abs(bounds.max.getComponent(i)-f.faceMax[i])<=tolerance);
    if(ok)return {id:f.id,scale:f.scale,position:new Vector3(...f.translation)};
  }
  return null;
}

export function mountPrivateSpeakingFace(winged,donor){
  if(!inspectGuardianRigIntegrity(donor).valid)throw Error('Face donor does not pass rig integrity');
  const head=winged.getObjectByName('STAAR_Guardian_Head');
  const original=[];
  const parts=[];
  winged.traverse(node=>{if(node.isSkinnedMesh&&node.material?.name==='Guardian_Head')original.push(node);});
  donor.traverse(node=>{
    if(node.isMesh && FACE_TARGETS.every(t=>Number.isInteger(node.morphTargetDictionary?.[t])))parts.push(node);
  });
  if(!head?.isBone || original.length!==1 || parts.length!==5)throw Error('Unexpected private rig layout');
  winged.updateMatrixWorld(true); donor.updateMatrixWorld(true);
  const face=donor.getObjectByName('GuardianContinuousHeadSkinned');
  const before=new Box3().setFromObject(face,true);
  // B254 correction: the old rule scaled the face to the winged head's bounding box, which includes the high
  // collar, so the face came out 23% too large (0.397 instead of 0.321). Only a donor whose face geometry
  // matches the verified Build 228-lineage face is mounted, with the landmark fit measured offline
  // (eyes to lip line + pupil distance, crown seated like the winged head, face on the body midline).
  const fit=verifiedDonorFit(before);
  if(!fit)throw Error('Face donor geometry does not match a verified fit');
  const {scale,position}=fit;
  const mount=new Group(); mount.matrixAutoUpdate=false;
  mount.matrix.copy(head.matrixWorld.clone().invert().multiply(new Matrix4().makeScale(scale,scale,scale).setPosition(position)));
  const visible=new Set(parts);
  donor.traverse(node=>{
    if(node.isMesh)node.visible=visible.has(node);
    if(node.isBone)node.name='DonorQA_'+node.name;
  });
  original[0].visible=false;
  head.add(mount);mount.add(donor);
  winged.updateMatrixWorld(true);
  return donor;
}

export function createPrivateWingPose(root,clips){
  const names=['Guardian_Fly_Hover','Guardian_Land'];
  const axisNames=['Root','Mid','Tip'].flatMap(part=>['L','R'].map(side=>'STAAR_Wing_'+part+'_'+side));
  const targets=axisNames.map(name=>root.getObjectByName(name));
  if(!targets.every(node=>node?.isBone))throw Error('Missing wing joints');
  const states=names.map(name=>{
    const clip=clips.find(value=>value.name===name);
    if(!(clip?.duration>0))throw Error('Missing wing clip: '+name);
    const samplers=axisNames.map(joint=>clip.tracks.find(t=>t.name===joint+'.quaternion')?.createInterpolant());
    if(samplers.some(x=>!x))throw Error('Missing animated wing joint: '+name);
    return {clip,samplers};
  });
  const sampled=new Quaternion();
  const current=new Quaternion();
  return (landing,progress)=>{
    const state=states[landing?1:0];
    const t=Math.max(0,Math.min(1,progress))*state.clip.duration;
    for(const [i,target] of targets.entries()){
      sampled.fromArray(state.samplers[i].evaluate(t)).normalize();
      // Ease the first 15% of touchdown from the final hover orientation.
      if(landing && progress<.15){
        current.fromArray(states[0].samplers[i].evaluate(states[0].clip.duration)).normalize();
        sampled.slerp(current,1-Math.max(0,progress)/.15);
      }
      target.quaternion.copy(sampled);
    }
  };
}
