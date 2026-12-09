import {AnimationMixer,LoopOnce,LoopRepeat,Matrix4,Quaternion,Vector3} from 'three';

/** Build236: clip-safe 3D body animation controller.
 * Only call after the production GLB loader's independent receipt validation;
 * approvedAsset is NOT itself an authentication/acceptance receipt.
 * Facial morph targets, jaw, lips, neck, and face-head rotations are NEVER driven.
 */
// Reject superficially well-named clips that omit limbs, repeat tracks, or
// have malformed keyframes; renderer receipts alone do not validate motion.
const BODY_JOINTS=Object.freeze(['Pelvis','Spine','Chest','UpperArm_L','UpperArm_R',
 'Forearm_L','Forearm_R','Thigh_L','Thigh_R','Calf_L','Calf_R','Foot_L','Foot_R']);
const BODY_TRACK_SCHEMA=new Map(BODY_JOINTS.map(joint=>[
 'B230_QA_Joint_'+joint+(joint==='Pelvis'?'.position':'.quaternion'),
 joint==='Pelvis'?'vector':'quaternion',
]));
function validBodyClip(clip){
 if(!clip||!Number.isFinite(clip.duration)||clip.duration<=0||clip.duration>30||
    !Array.isArray(clip.tracks)||clip.tracks.length!==BODY_TRACK_SCHEMA.size)return false;
 const seen=new Set();
 for(const track of clip.tracks){
  if(!track||!BODY_TRACK_SCHEMA.has(track.name)||seen.has(track.name))return false;
  seen.add(track.name);
  const kind=BODY_TRACK_SCHEMA.get(track.name);
  if(track.ValueTypeName!==kind)return false;
  const size=kind==='quaternion'?4:3;
  const {times,values}=track;
  if(!times||!values||!Number.isSafeInteger(times.length)||
     times.length<2||times.length>3000||values.length!==times.length*size)return false;
  for(let i=0;i<times.length;i++){
   const time=times[i];
   if(!Number.isFinite(time)||time<0||time>clip.duration+.002||
      (i>0&&time<=times[i-1]))return false;
   let norm=0;
   for(let k=0;k<size;k++){
    const v=values[i*size+k];if(!Number.isFinite(v))return false;
    norm+=v*v;
   }
   if(kind==='quaternion'&&(norm<.9||norm>1.1))return false;
  }
 }
 return seen.size===BODY_TRACK_SCHEMA.size;
}
const NAMES=Object.freeze({
 walk:'WALK_IN_PLACE_BODY_QA',
 run:'RUN_IN_PLACE_BODY_QA',
 walkStart:'BUILD236_WALK_START_BODY_QA',
 walkStop:'BUILD236_WALK_STOP_BODY_QA',
 runStart:'BUILD236_RUN_START_BODY_QA',
 runStop:'BUILD236_RUN_STOP_BODY_QA',
});
const finite=x=>typeof x==='number'&&Number.isFinite(x);

// B254: clips carry a root-motion curve (extras.STAAR_B254_Locomotion) measured from the foot points that touch
// the ground. Moving the character root by that curve keeps each planted foot still in the world, so the
// in-place clips no longer slide. Returns null for anything malformed; the controller then stays in place.
export function readRootMotion(extras){
 const clips=extras?.STAAR_B254_Locomotion?.schema==='staar-guardian-root-motion-v1'?extras.STAAR_B254_Locomotion.clips:null;
 if(!clips||typeof clips!=='object')return null;
 const out=new Map();
 for(const [name,c] of Object.entries(clips)){
  const n=c?.forward_m?.length;
  if(!Number.isInteger(n)||n<2||n>3000||c.right_m?.length!==n||!finite(c.duration)||c.duration<=0||
     ![...c.forward_m,...c.right_m].every(finite))continue;
  out.set(name,{duration:c.duration,loop:c.loop===true,forward:Float64Array.from(c.forward_m),right:Float64Array.from(c.right_m)});
 }
 return out.size?out:null;
}
const sampleCurve=(c,t)=>{
 const u=Math.max(0,Math.min(1,t/c.duration))*(c.forward.length-1),i=Math.min(Math.floor(u),c.forward.length-2),f=u-i;
 return [c.right[i]+(c.right[i+1]-c.right[i])*f,c.forward[i]+(c.forward[i+1]-c.forward[i])*f];
};

// B254 ground guard: while two clips cross-fade, the blended legs can dip a foot below the ground even though
// each clip on its own keeps contact. After every update the lowest foot point (real skinning of the foot
// vertices) is measured and the pelvis is lifted by exactly that much. Steady clips need ~0 lift.
export function createFootGroundGuard(root,mesh,footBoneNames){
 const pos=mesh?.geometry?.attributes?.position,si=mesh?.geometry?.attributes?.skinIndex,sw=mesh?.geometry?.attributes?.skinWeight;
 const bones=mesh?.skeleton?.bones;if(!pos||!si||!sw||!bones)return null;
 const ids=footBoneNames.map(n=>bones.findIndex(b=>b.name===n));if(ids.some(i=>i<0))return null;
 const verts=[];
 for(let i=0;i<pos.count;i++){let w=0;for(let k=0;k<4;k++)if(ids.includes(si.getComponent(i,k)))w+=sw.getComponent(i,k);if(w>.5)verts.push(i);}
 const pelvis=root.getObjectByName('B230_QA_Joint_Pelvis');if(!verts.length||!pelvis?.parent)return null;
 const v=new Vector3(),inv=new Matrix4(),q=new Quaternion(),up=new Vector3();
 return {vertices:verts.length,apply(){
  root.updateMatrixWorld(true);inv.copy(root.matrixWorld).invert();let low=Infinity;
  for(const i of verts){v.fromBufferAttribute(pos,i);mesh.applyBoneTransform(i,v);v.applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);if(v.y<low)low=v.y;}
  if(!(low<0))return 0;
  // root-space up, expressed in the pelvis parent's frame
  pelvis.parent.getWorldQuaternion(q).premultiply(root.getWorldQuaternion(new Quaternion()).invert()).invert();
  up.set(0,1,0).applyQuaternion(q);pelvis.position.addScaledVector(up,-low);root.updateMatrixWorld(true);return -low;
 }};
}

// B255 planted-foot anchor. Root motion is exact for each clip on its own, but while two clips cross-fade
// (walk↔run, start, stop) or while he turns, the blended legs still move a planted foot. After every update
// this skins the foot vertices that were on the ground in the previous frame and still are, in the root's
// PARENT frame (the hub mount turns with the camera, so world space would fight it), and shifts the root
// horizontally by the opposite of their mean drift. The planted foot stays still; a foot in the air is free.
export function createFootPlantAnchor(root,mesh,footBoneNames,{contactHeight=.012,patch=.004,maxSpeed=6}={}){
 const pos=mesh?.geometry?.attributes?.position,si=mesh?.geometry?.attributes?.skinIndex,sw=mesh?.geometry?.attributes?.skinWeight;
 const bones=mesh?.skeleton?.bones;if(!pos||!si||!sw||!bones)return null;
 const ids=footBoneNames.map(n=>bones.findIndex(b=>b.name===n));if(ids.length!==2||ids.some(i=>i<0))return null;
 const feet=ids.map(id=>{const out=[];for(let i=0;i<pos.count;i++){let w=0;for(let k=0;k<4;k++)if(si.getComponent(i,k)===id)w+=sw.getComponent(i,k);if(w>.5)out.push(i);}return Int32Array.from(out);});
 if(feet.some(f=>!f.length))return null;
 const v=new Vector3(),w=new Vector3(),inRoot=new Matrix4(),inParent=new Matrix4(),rootY=feet.map(f=>new Float32Array(f.length)),
  px=feet.map(f=>new Float32Array(f.length)),pz=feet.map(f=>new Float32Array(f.length));
 let previous=[null,null],largest=0;
 return {vertices:feet[0].length+feet[1].length,
  reset(){previous=[null,null];},
  get largestCorrectionMeters(){return largest;},
  apply(dt=1/60){
   root.updateMatrixWorld(true);inRoot.copy(root.matrixWorld).invert();
   if(root.parent)inParent.copy(root.parent.matrixWorld).invert();else inParent.identity();
   let sx=0,sz=0,n=0;const next=[null,null];
   for(let f=0;f<2;f++){
    const list=feet[f];let low=Infinity;
    for(let j=0;j<list.length;j++){
     v.fromBufferAttribute(pos,list[j]);mesh.applyBoneTransform(list[j],v);v.applyMatrix4(mesh.matrixWorld);
     w.copy(v);v.applyMatrix4(inRoot);rootY[f][j]=v.y;if(v.y<low)low=v.y;
     w.applyMatrix4(inParent);px[f][j]=w.x;pz[f][j]=w.z;
    }
    if(!(low<contactHeight))continue;
    const touching=new Map();
    for(let j=0;j<list.length;j++)if(rootY[f][j]<low+patch)touching.set(j,[px[f][j],pz[f][j]]);
    const before=previous[f];
    // a foot skimming just above the ground counts far less than a foot standing on it
    const weight=(1-Math.max(0,low)/contactHeight)**3;
    let fx=0,fz=0,fn=0;
    if(before)for(const [j,[x,z]] of touching){const b=before.get(j);if(b){fx+=x-b[0];fz+=z-b[1];fn++;}}
    if(fn){sx+=weight*fx/fn;sz+=weight*fz/fn;n+=weight;}
    next[f]=touching;
   }
   let dx=0,dz=0;
   if(n){dx=-sx/n;dz=-sz/n;
    // never faster than a real stride can slip (maxSpeed, rig m/s): a contact patch that changes a lot between two
    // frames is not drift to cancel
    const k=Math.hypot(dx,dz)/(Math.abs(root.scale.x)||1),cap=maxSpeed*dt;if(k>cap){dx*=cap/k;dz*=cap/k;}
    root.position.x+=dx;root.position.z+=dz;root.updateMatrixWorld(true);
    for(const t of next)if(t)for(const p of t.values()){p[0]+=dx;p[1]+=dz;}}
   previous=next;
   const moved=Math.hypot(dx,dz);if(moved>largest)largest=moved;return moved;
  }};
}

export function createGuardianLocomotion(root, clips=[],{approvedAsset=false,reducedMotion=false,rootMotion=null,onRootMotion=null,groundGuard=null,plantAnchor=null,poseLayer=null}={}){
 const mixer=new AnimationMixer(root);
 const joints=new Map(BODY_JOINTS.map(j=>['B230_QA_Joint_'+j,0]));
 root.traverse(node=>{if(joints.has(node.name))joints.set(node.name,joints.get(node.name)+1);});
 const validSkeleton=[...joints.values()].every(count=>count===1);
 const actions=new Map(),outgoing=[];
 let disposed=false,mode='idle',phase='idle',active=null,pending=null;
 if(approvedAsset===true&&!reducedMotion&&Array.isArray(clips)){
  for(const name of Object.values(NAMES)){
   const source=clips.find(c=>c?.name===name);
   if(!validSkeleton||!validBodyClip(source))continue;
   const clip=source.clone();
   actions.set(name,mixer.clipAction(clip));
  }
 }
 const ready=Object.values(NAMES).every(name=>actions.has(name));
 // B255: the stop clips begin from one particular stride. Stopping from any other point of the loop forced a
 // 0.12 s blend between two different leg poses (feet moved up to 5 cm in a frame). Each loop's best entry
 // time into its stop clip is found once from the leg tracks; a stop request finishes the stride to it.
 const stopEntry=new Map();
 if(ready){
  const LEG=['Pelvis','Thigh_L','Thigh_R','Calf_L','Calf_R','Foot_L','Foot_R'];
  const legs=clip=>LEG.map(j=>clip.tracks.find(t=>t.name==='B230_QA_Joint_'+j+(j==='Pelvis'?'.position':'.quaternion')).createInterpolant());
  for(const [loop,stop] of [[NAMES.walk,NAMES.walkStop],[NAMES.run,NAMES.runStop]]){
   const a=legs(actions.get(loop).getClip()),target=legs(actions.get(stop).getClip()).map(i=>Array.from(i.evaluate(0)));
   const d=actions.get(loop).getClip().duration;let best=0,bestCost=Infinity;
   for(let k=0;k<120;k++){
    const t=d*k/120;let cost=0;
    a.forEach((it,j)=>{const v=it.evaluate(t),w=target[j];
     if(j===0)cost+=10*((v[0]-w[0])**2+(v[1]-w[1])**2+(v[2]-w[2])**2);
     else cost+=1-Math.abs(v[0]*w[0]+v[1]*w[1]+v[2]*w[2]+v[3]*w[3]);});
    if(cost<bestCost){bestCost=cost;best=t;}
   }
   stopEntry.set(loop,{stop,time:best});
  }
 }
 let stopAt=null,stopAfterStart=null;
 const curves=ready&&rootMotion instanceof Map&&Object.values(NAMES).every(name=>rootMotion.has(name))?rootMotion:null;
 let travelled=0,lifted=0;
 const start=(name,{loop=false}={})=>{
  const incoming=actions.get(name);if(!incoming)return false;
  settle=0;stopAt=null;
  // Build240: a quick walk→run→walk switch may reuse an action before an old
  // fade-out timer expires. Remove its stale stop request before reactivating.
  for(let i=outgoing.length-1;i>=0;i--){
   if(outgoing[i].action===incoming)outgoing.splice(i,1);
  }
  if(active&&active!==incoming){
   // Only one delayed stop can belong to an action at a time.
   for(let i=outgoing.length-1;i>=0;i--){
    if(outgoing[i].action===active)outgoing.splice(i,1);
   }
   active.fadeOut(.12);outgoing.push({action:active,seconds:.13});
  }
  incoming.reset();
  incoming.setLoop(loop?LoopRepeat:LoopOnce,loop?Infinity:1);
  incoming.clampWhenFinished=!loop;
  incoming.setEffectiveTimeScale(1);
  incoming.setEffectiveWeight(1);
  incoming.fadeIn(.12).play();
  active=incoming;phase=name;
  return true;
 };
 // B255: a finished stop clip used to be stopped outright, so the skeleton jumped from the last stopping
 // frame to its rest stance in one frame (up to 5 cm at the feet). It now fades back over SETTLE seconds
 // while the ground guard and the planted-foot anchor still run, and only then reports idle.
 const SETTLE=.45;let settle=0;
 const onFinished=e=>{
  if(disposed||e.action!==active)return;
  if(pending){const name=pending;pending=null;start(name,{loop:true});if(stopAfterStart){stopAt=stopAfterStart;stopAfterStart=null;}}
  else if(mode==='idle'){
   for(let i=outgoing.length-1;i>=0;i--)if(outgoing[i].action===active)outgoing.splice(i,1);
   active.fadeOut(SETTLE);outgoing.push({action:active,seconds:SETTLE+.01});active=null;phase='settle';settle=SETTLE;
  }
 };
 mixer.addEventListener('finished',onFinished);
 return {
  ready,
  setMode(next){
   if(disposed||!ready||!['idle','walk','run'].includes(next))return false;
   if(mode===next)return true;
   let previous=mode;mode=next;pending=null;stopAfterStart=null;
   if(stopAt){
    // A stop is waiting for the end of the stride: carry on in the loop he is already in.
    const loopMode=active===actions.get(NAMES.walk)?'walk':'run';stopAt=null;
    if(next===loopMode)return true;
    previous=loopMode;
   }
   if(next==='idle'){
    const loop=previous==='walk'?NAMES.walk:previous==='run'?NAMES.run:null,entry=loop&&stopEntry.get(loop);
    if(entry&&active===actions.get(loop))stopAt=entry;
    else if(entry&&active===actions.get(loop===NAMES.walk?NAMES.walkStart:NAMES.runStart)){
     // still in the start clip: let it run into the loop and stop at the loop's entry pose
     pending=loop;stopAfterStart=entry;
    }
    else if(previous==='walk')start(NAMES.walkStop);
    else if(previous==='run')start(NAMES.runStop);
    else {active?.stop();active=null;phase='idle';}
   }else if(previous==='idle'){
    // a stop queued during this gait's start clip is simply cancelled: the start runs on into the loop
    if(active===actions.get(NAMES[next+'Start'])&&phase===NAMES[next+'Start'])pending=NAMES[next];
    else{pending=NAMES[next];start(NAMES[next+'Start']);}
   }else{
    // Direct walk/run crossfade avoids applying a rest-pose start clip
    // in the middle of a moving stride; the new loop starts at the same gait phase.
    const from=active,phase0=from?from.time/from.getClip().duration:0;
    start(NAMES[next],{loop:true});
    if(active&&from&&active!==from)active.time=phase0*active.getClip().duration;
   }
   return true;
  },
  update(deltaSeconds,visible=true){
   if(disposed||!visible||!finite(deltaSeconds)||deltaSeconds<=0)return;
   const dt=Math.min(deltaSeconds,.10);
   const before=new Map();
   if(curves&&onRootMotion)for(const [name,action] of actions)if(action.isRunning())before.set(name,action.time);
   const loopBefore=stopAt&&active?active.time:null;
   mixer.update(dt);
   if(stopAt&&active&&loopBefore!==null){
    const s=stopAt.time,t0=loopBefore,t1=active.time,d=active.getClip().duration;
    if(t1>=t0?(t0<=s&&s<=t1):(s>=t0||s<=t1)){
     const name=stopAt.stop;start(name);
     // the overshoot past the entry time is already part of the stop clip
     active.time=Math.min(((t1-s)%d+d)%d,dt);
    }
   }
   // B269: the whole-body layer (arms, hips, chest, head, even knees) on top of the clip, before the feet are held
   poseLayer?.apply(dt,phase);
   if(groundGuard&&phase!=='idle')lifted=Math.max(lifted,groundGuard.apply());
   if(curves&&onRootMotion){
    let dr=0,df=0;
    for(const [name,t0] of before){
     const action=actions.get(name),c=curves.get(name),w=action.getEffectiveWeight();
     if(!c||!(w>0))continue;
     const t1=action.time;let d;
     const a=sampleCurve(c,t0),b=sampleCurve(c,t1);
     if(c.loop&&t1<t0){const e=sampleCurve(c,c.duration),z=sampleCurve(c,0);d=[e[0]-a[0]+b[0]-z[0],e[1]-a[1]+b[1]-z[1]];}
     else d=[b[0]-a[0],b[1]-a[1]];
     dr+=w*d[0];df+=w*d[1];
    }
    if(dr||df){travelled+=Math.hypot(dr,df);onRootMotion(dr,df);}
   }
   // B255: what root motion cannot know about (cross-fades, turning) is taken out at the planted foot.
   if(plantAnchor){if(phase!=='idle')plantAnchor.apply(dt);else plantAnchor.reset();}
   for(let i=outgoing.length-1;i>=0;i--){
    outgoing[i].seconds-=dt;
    if(outgoing[i].seconds<=0){outgoing[i].action.stop();outgoing.splice(i,1);}
   }
   if(phase==='settle'&&(settle-=dt)<=0){settle=0;phase='idle';}
  },
  // B255: forward distance (rig metres, from the root-motion curves) he still covers if a stop is requested now:
  // the rest of the current clip up to the stop clip's entry pose, plus the stop clip itself. The scene starts
  // braking exactly when this no longer fits in his free space. Null without curves.
  stoppingDistance(){
   if(!curves||!active)return curves?0:null;
   const fwd=(name,t0,t1)=>{const c=curves.get(name);if(!c)return 0;return sampleCurve(c,t1)[1]-sampleCurve(c,t0)[1];};
   const name=phase,t=active.time;
   const loopOf=n=>n===NAMES.walk||n===NAMES.walkStart?NAMES.walk:n===NAMES.run||n===NAMES.runStart?NAMES.run:null;
   const loop=loopOf(name),entry=loop&&stopEntry.get(loop);
   if(name===NAMES.walkStop||name===NAMES.runStop)return Math.max(0,fwd(name,t,curves.get(name).duration));
   if(!entry)return 0;
   const d=curves.get(loop).duration,FADE=.12;
   // the loop keeps striding at a falling weight through the 0.12 s cross-fade into the stop clip (about half of it)
   const fadeOverrun=.5*(entry.time+FADE<=d?fwd(loop,entry.time,entry.time+FADE):fwd(loop,entry.time,d)+fwd(loop,0,entry.time+FADE-d));
   const stopTotal=fwd(entry.stop,0,curves.get(entry.stop).duration)+fadeOverrun;
   if(name===loop){
    // stride to the entry time, wrapping once round the loop if it is behind us
    const toEntry=entry.time>=t?fwd(loop,t,entry.time):fwd(loop,t,d)+fwd(loop,0,entry.time);
    return Math.max(0,toEntry+stopTotal);
   }
   // in a start clip: finish it, then the loop from its beginning to the entry
   return Math.max(0,fwd(name,t,curves.get(name).duration)+fwd(loop,0,entry.time)+stopTotal);
  },
  fadeOverrun(loop,entry){
   const c=curves.get(loop),d=c.duration,f=(a,b)=>sampleCurve(c,b)[1]-sampleCurve(c,a)[1];
   return .5*(entry.time+.12<=d?f(entry.time,entry.time+.12):f(entry.time,d)+f(0,entry.time+.12-d));
  },
  // shortest complete walk or run from standing (rig metres): start clip, the loop up to its stop entry, the stop
  minimumStoppingDistance(gait){
   const loop=gait==='run'?NAMES.run:NAMES.walk,start=gait==='run'?NAMES.runStart:NAMES.walkStart,entry=stopEntry.get(loop);
   if(!curves||!entry)return null;
   const total=n=>{const c=curves.get(n);return sampleCurve(c,c.duration)[1]-sampleCurve(c,0)[1];};
   const c=curves.get(loop);
   return total(start)+(sampleCurve(c,entry.time)[1]-sampleCurve(c,0)[1])+total(entry.stop)+this.fadeOverrun(loop,entry);
  },
  snapshot:()=>({schema:'staar-guardian-build236-locomotion-private-qa-v1',ready,mode,phase,
    rootMotion:Boolean(curves&&onRootMotion),travelledMeters:travelled,groundGuard:Boolean(groundGuard),maxGuardLiftMeters:lifted,
    plantAnchor:Boolean(plantAnchor),maxAnchorCorrectionMeters:plantAnchor?.largestCorrectionMeters??0,
    facialTracksDriven:false,assetReceiptInspectedByController:false,
    physicalIphoneMotionCertified:false,finalBodyArtApproved:false}),
  dispose(){
   if(disposed)return;
   disposed=true;pending=null;mode='idle';
   mixer.removeEventListener('finished',onFinished);
   mixer.stopAllAction();mixer.uncacheRoot(root);outgoing.length=0;
  }
 };
}
