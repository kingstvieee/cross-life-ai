import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneAction} from '../src/scene-events.ts';
import {modelRoomTools,worldIds} from '../scene-src/navigation.js';
test('room tools agree across the asset and sandbox host boundaries',()=>{
 for(const room of worldIds) for(const [world,actions] of Object.entries(modelRoomTools)) for(const action of actions) {
  const allow=world===room||(room==='home'&&action==='checkins');
  assert.equal(sceneAction({source:'staar-scene-v1',type:'select',world:room,action},room),allow?action:null);
 }
 for(const world of worldIds) for(const action of ['https://example.org','send-mail','unlock-door','../connections'])
  assert.equal(sceneAction({source:'staar-scene-v1',type:'select',world,action},world),null);
});
test('owner and variant checks precede navigation for private room tools',()=>{
 const app=readFileSync(new URL('../app/environment.tsx',import.meta.url),'utf8');
 assert.match(app,/if \(owner && world === 'work' && value === 'work-focus'\)/);
 assert.match(app,/if \(owner && world === 'relationships' && variant === 'realm' && value === 'relationship-notes'/);
 assert.match(app,/relationshipNotesMode\(value, user\) === 'relationship-notes'/);
});
