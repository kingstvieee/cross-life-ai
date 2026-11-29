import {roomViewFov} from '../scene-src/room-camera-fit.js';
import assert from 'node:assert/strict';
import test from 'node:test';
test('portrait framing preserves horizontal space for the original art and side controls',()=>{
 const points=[[-5.5,2.25,-14],[5.5,2.25,-14],[-4.2,-1.2,-9],[4.2,-1.2,-9]];
 const fov=roomViewFov(points,.8);
 assert.ok(fov>48 && fov<80);
 const tangent=Math.tan(fov*Math.PI/360);
 for(const [x,y,z] of points){
  assert.ok(Math.abs(x/(z*.8*tangent))<=.860001);
  assert.ok(Math.abs(y/(z*tangent))<=.860001);
 }
 assert.equal(roomViewFov(points,1.65),48);
});
test('bad coordinates and transient zero aspect do not affect the projection',()=>{
 assert.equal(roomViewFov([[17,17,5],[0,1,NaN]],.8),48);
 assert.equal(roomViewFov([[17,17,-5]],0),48);
 assert.equal(roomViewFov([[150,17,-5]],.8),80);
});
