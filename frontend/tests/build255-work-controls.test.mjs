import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh} from '../scene-src/node_modules/three/build/three.module.js';
import {workControls,workDestination} from '../scene-src/work-controls.js';
import {fallbackActions,worldIds} from '../scene-src/navigation.js';
import {modelControls,hitControl} from '../scene-src/model-navigation.js';
import {sceneAction,sceneFallbackActions} from '../src/scene-events.ts';
const expected=[['conversation:0','/chat',{choice:0}],['connections','/connections',{world:'work'}],['conversation:1','/chat',{choice:1}],['conversation:2','/chat',{choice:2}],['work:focus','/work-focus',{}],['work:save-focus','/work-focus',{section:'save'}],['work:hub-focus','/work-focus',{section:'visibility'}],['work:review','/work-focus',{section:'review'}],['work:gmail','/connections',{world:'work',tool:'gmail'}],['work:google-calendar','/connections',{world:'work',provider:'google'}],['work:microsoft-calendar','/connections',{world:'work',provider:'microsoft'}],['work:teams','/connections',{world:'work',tool:'teams'}],['work:microsoft365','/connections',{world:'work',tool:'microsoft365'}],['work:google-docs','/connections',{world:'work',tool:'google-docs'}],['work:linkedin','/connections',{world:'work',tool:'linkedin'}]];
const event=(action,world='work')=>({source:'staar-scene-v1',type:'select',world,action});
const root=new Group();const leaves=[];for(const c of workControls){const n=new Group(),m=new Mesh();n.userData={staarAction:c.action,staarLabel:c.label};root.add(n);n.add(m);leaves.push(m);}
const registered=modelControls(root,'work');
test('inventory count',()=>assert.equal(workControls.length,15));
test('unique IDs',()=>assert.equal(new Set(workControls.map(c=>c.id)).size,15));
test('unique actions',()=>assert.equal(new Set(workControls.map(c=>c.action)).size,15));
test('ordered IDs',()=>assert.deepEqual(workControls.map(c=>c.id),expected.map((_,i)=>`W${String(i+1).padStart(2,'0')}`)));
for(const [i,[action,path,params]] of expected.entries()){
 const id=`W${String(i+1).padStart(2,'0')}`;
 test(`${id} model registration`,()=>assert.equal(registered.filter(c=>c.action===action).length,1));
 test(`${id} nested mesh hit`,()=>assert.equal(hitControl(leaves[i],registered)?.action,action));
 test(`${id} host event`,()=>assert.equal(sceneAction(event(action),'work'),action));
 test(`${id} authorized route`,()=>assert.deepEqual(workDestination(action,true),{pathname:path,params}));
 test(`${id} accessible fallback parity`,()=>assert.deepEqual(sceneFallbackActions('work')[i],fallbackActions('work')[i]));
}
for(const [i,[action]] of expected.slice(0,10).entries())test(`authorization denial ${i+1}`,()=>assert.equal(workDestination(action,false),null));
for(const action of ['https://evil.example','javascript:alert(1)','work:unknown','world:hub','work:gmail?url=x','conversation:9','checkins','__proto__'])test(`reject ${action}`,()=>assert.equal(sceneAction(event(action),'work'),null));
for(const world of worldIds.filter(w=>w!=='work'))test(`preserve ${world} portal fallback`,()=>assert.deepEqual(fallbackActions(world),sceneFallbackActions(world)));
test('hub fallback parity',()=>assert.deepEqual(fallbackActions('hub'),sceneFallbackActions('hub')));
test('unknown portal fallback parity',()=>assert.deepEqual(fallbackActions('unknown'),sceneFallbackActions('unknown')));
// Explicit private acceptance lane requires real assets and Chrome; no fixture substitution.
import {runWorkBrowserAcceptance} from './helpers/work-browser-acceptance.mjs';
const browserRequired=process.env.STAAR_WORK_BROWSER_ACCEPTANCE==='1';
let browserRun;
for(const [i,[action,path,params]] of expected.entries())test(`W${String(i+1).padStart(2,'0')} browser interaction ${action}`,{skip:!browserRequired,timeout:120000},async()=>{
 browserRun??=runWorkBrowserAcceptance();const results=await browserRun;const r=results[i];
 assert.equal(results.length,15);assert.equal(r.actual,action);assert.equal(r.selectionCount,1);assert.deepEqual(r.route,{pathname:path,params});assert.equal(r.denied,null);
});
