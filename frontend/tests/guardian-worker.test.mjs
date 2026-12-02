import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, BACKEND } from '../../hosting/guardian-worker.mjs';
const origin = 'https://hub.example.test';
const token = 'a'.repeat(64);
const cookie = `__Host-staar_web_session=${token}`;
test('web handoff stores a first-party HttpOnly session without exposing its token', async () => {
  const response = await handle(new Request(origin+'/api/auth/web/exchange', {method:'POST', headers:{Origin:origin}, body:JSON.stringify({code:'one-use',verifier:'held-in-browser'})}), {}, async (url, init) => {
    assert.equal(url, BACKEND+'/api/auth/web/exchange'); assert.equal(init.redirect,'manual');
    return Response.json({session_token:token,user:{user_id:'owner',is_demo:false}});
  });
  assert.equal(response.status,200); assert.match(response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; Max-Age=604800/);
  assert.deepEqual(await response.json(),{user:{user_id:'owner',is_demo:false}});
});
test('session survives independent page requests without browser token storage', async () => {
  for (let attempt=0;attempt<2;attempt++) {
    const response=await handle(new Request(origin+'/api/auth/me',{headers:{Cookie:cookie}}),{},async (url, init)=>{
      assert.equal(init.headers.get('Authorization'),`Bearer ${token}`);assert.equal(init.headers.has('Cookie'),false);return Response.json({user_id:'owner'});
    });
    assert.equal((await response.json()).user_id,'owner');
  }
});
test('foreign origins and anonymous private writes never reach the backend',async()=>{
  const forbidden=()=>{throw new Error('unauthorized transport');};
  assert.equal((await handle(new Request(origin+'/api/user/profile',{method:'POST',headers:{Origin:'https://evil.test',Cookie:cookie}}),{},forbidden)).status,403);
  assert.equal((await handle(new Request(origin+'/api/user/profile',{method:'POST',headers:{Origin:origin}}),{},forbidden)).status,401);
});
test('logout clears the local session even if the backend fails',async()=>{
 const response=await handle(new Request(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie}}),{},async()=>{throw new Error('offline');});
 assert.equal(response.status,502);assert.match(response.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('upstream redirects are not followed with account authority',async()=>{
 const response=await handle(new Request(origin+'/api/user/profile',{headers:{Cookie:cookie}}),{},async()=>new Response(null,{status:302,headers:{Location:'https://evil.test'}}));assert.equal(response.status,502);
});
test('static requests use the asset binding',async()=>assert.equal((await handle(new Request(origin+'/'),{ASSETS:{fetch:async()=>new Response('Hub')}})).status,200));

// Pin the release gateway to the same production issuer-side database as web login.
test('production identity origin is shared by gateway and browser login', async () => {
 const {readFileSync}=await import('node:fs');
 const config=readFileSync(new URL('../src/backend-config.ts',import.meta.url),'utf8');
 assert.equal(BACKEND,'https://staarwardd-guardian-production.onrender.com');
 assert.ok(config.includes(`PRODUCTION_IDENTITY_ORIGIN = "${BACKEND}"`));
 assert.match(config,/sameOriginApi && origin !== PRODUCTION_IDENTITY_ORIGIN/);
});
test('one-time web grant, readback, reload and logout all use production', async () => {
 let consumed=false, active=false;
 const transport=async(url,init)=>{
   assert.equal(new URL(url).origin,BACKEND);
   if(url.endsWith('/web/exchange')) {
     if(consumed)return Response.json({detail:'replayed'},{status:401});
     consumed=true;active=true;return Response.json({session_token:token,user:{user_id:'owner',is_demo:false}});
   }
   assert.equal(init.headers.get('Authorization'),`Bearer ${token}`);
   if(url.endsWith('/logout')){active=false;return Response.json({ok:true});}
   return active?Response.json({user_id:'owner'}):Response.json({detail:'invalid_session'},{status:401});
 };
 const exchange=()=>handle(new Request(origin+'/api/auth/web/exchange',{method:'POST',headers:{Origin:origin},body:JSON.stringify({code:'test-grant',verifier:'test-verifier'})}),{},transport);
 const first=await exchange();assert.equal(first.status,200);assert.match(first.headers.get('Set-Cookie'),/^__Host-staar_web_session=.*; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800$/);
 assert.equal((await exchange()).status,401);
 for(let n=0;n<2;n++)assert.equal((await handle(new Request(origin+'/api/auth/me',{headers:{Cookie:cookie}}),{},transport)).status,200);
 const logout=await handle(new Request(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie}}),{},transport);
 assert.equal(logout.status,200);assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
 assert.equal((await handle(new Request(origin+'/api/auth/me',{headers:{Cookie:cookie}}),{},transport)).status,401);
});
