import test from 'node:test';
import assert from 'node:assert/strict';
import {createGateway} from './gateway.mjs';
function setup(allowed=true){
 const events=[];let calls=0;
 const gateway=createGateway({agents:[{id:'local',capabilities:['draft'],run:async()=>++calls}],authorize:async()=>allowed,audit:async e=>events.push(e)});
 return {gateway,events,calls:()=>calls};
}
const request={principal:{id:'test'},agentId:'local',capability:'draft',input:'example'};
test('approved capability executes and audits',async()=>{const s=setup();assert.equal((await s.gateway.dispatch(request)).output,1);assert.deepEqual(s.events.map(e=>e.status),['authorized','completed']);});
test('authorization denied',async()=>{const s=setup(false);await assert.rejects(s.gateway.dispatch(request));assert.equal(s.calls(),0);});
test('unknown capability denied',async()=>{const s=setup();await assert.rejects(s.gateway.dispatch({...request,capability:'publish'}));assert.equal(s.calls(),0);});
test('unknown agent denied',async()=>{const s=setup();await assert.rejects(s.gateway.dispatch({...request,agentId:'remote'}));assert.equal(s.calls(),0);});
test('missing principal denied',async()=>{const s=setup();await assert.rejects(s.gateway.dispatch({...request,principal:null}));assert.equal(s.calls(),0);});
test('audit failure prevents dispatch',async()=>{let calls=0;const g=createGateway({agents:[{id:'local',capabilities:['draft'],run:async()=>++calls}],authorize:async()=>true,audit:async()=>{throw Error('offline')}});await assert.rejects(g.dispatch(request));assert.equal(calls,0);});
