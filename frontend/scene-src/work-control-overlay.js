// Runtime-authored controls: leave the pinned architecture and collision GLBs intact.
import * as T from 'three';
import {workControls} from './work-controls.js';
export function installWorkControlOverlay(model, camera, scene, documentRef=document) {
  const root=new T.Group();root.name='STAAR Work interactive console';scene.add(root);
  const cards=[];
  for(const [i,c] of workControls.entries()){
    const canvas=documentRef.createElement('canvas');canvas.width=512;canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#111c2c';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#c9a66a';ctx.lineWidth=5;ctx.strokeRect(3,3,506,122);ctx.fillStyle='#ffffff';ctx.font='bold 30px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(c.label,256,64,480);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const card=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map,depthTest:false,depthWrite:false,toneMapped:false}));
    card.name='STAAR-'+c.id;card.userData={staarAction:c.action,staarLabel:c.label};card.renderOrder=1000+i;root.add(card);cards.push(card);
  }
  // Camera-relative console: actual raycastable geometry, no collision changes.
  function update(){
    camera.updateMatrixWorld(true);const distance=2.5,h=2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*distance,w=h*camera.aspect;
    root.position.copy(camera.position);root.quaternion.copy(camera.quaternion);
    const cols=camera.aspect<.85?2:3,rows=Math.ceil(cards.length/cols),cw=w*.88/cols,ch=Math.min(h*.42/rows,cw*.25);
    cards.forEach((card,i)=>{const col=i%cols,row=Math.floor(i/cols);card.position.set((col-(cols-1)/2)*cw,(rows-1-row)*ch*1.12-h*.29,-distance);card.scale.set(cw*.94,ch,1);});root.updateMatrixWorld(true);
  }
  update();return {root,cards,update};
}
