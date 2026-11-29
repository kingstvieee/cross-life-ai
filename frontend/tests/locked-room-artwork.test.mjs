import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { addLockedRoomArtwork } from '../src/room-artwork-bridge.ts';

test('the exact bytes pass intact, and unauthorized script or network URLs cannot enter the bridge', () => {
  const base64 = 'iVBORw0KGgoAAA==';
  const html = '<html><head><meta></head></html>';
  assert.equal(addLockedRoomArtwork(html,{mime:'image/png',base64}),
    '<html><head><meta><script>window.STAAR_LOCKED_ROOM_ARTWORK="data:image/png;base64,'+base64+'";</script></head></html>');
  for(const [mime, base64] of [['image/svg+xml','abc'], ['image/png','https://remote.example/art.png'],
    ['image/jpeg','</script><script>'],['image/png','x'.repeat(7_100_001)]]) {
    assert.throws(()=>addLockedRoomArtwork(html,{mime,base64}), /Invalid bundled room artwork/);
  }
});

test('the renderer waits for decoded art, then mounts one undistorted unlit image in the 3D scene',()=>{
  const worlds=readFileSync(new URL('../scene-src/worlds.js',import.meta.url),'utf8');
  const start=worlds.indexOf('function mountLockedRoomArtwork');
  const end=worlds.indexOf('const reportRoomImportFailure',start);
  const fn=worlds.slice(start,end);
  const calls=[], displayed=[];
  let finish;
  const ctx={window:{STAAR_LOCKED_ROOM_ARTWORK:'data:image/png;base64,xxx'},
    T: {
      TextureLoader: class {load(src,done) {calls.push(src); finish=done;}},
      SRGBColorSpace:'srgb',
      PlaneGeometry: class {constructor(width,height){Object.assign(this,{width,height});}},
      MeshBasicMaterial: class {constructor(args){Object.assign(this,args);}},
      Mesh:class {constructor(geometry,material){Object.assign(this,{geometry,material}); this.position={set(){}};}},
    },scene:{add(x){displayed.push(x);}}, disposed:false, roomFramingInputs:null,
    ok:()=>calls.push('ready'), bad:()=>calls.push('unavailable')};
  runInNewContext(fn+'\nmountLockedRoomArtwork(ok,bad)',ctx);
  assert.deepEqual(calls,['data:image/png;base64,xxx']);
  const tex={image:{width:2048,height:1152}};
  finish(tex);
  assert.equal(displayed.length,1);
  const art=displayed[0];
  assert.equal(art.geometry.width/art.geometry.height,2048/1152);
  assert.equal(art.material.map,tex);
  assert.equal(art.material.toneMapped,false);
  assert.equal(calls.at(-1),'ready');
});
