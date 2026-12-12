import {createRequire} from 'node:module';import http from 'node:http';import fs from 'node:fs';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');const [,,glb,out,jobs]=process.argv;const three='/home/user/cross-life-ai/frontend/scene-src/node_modules/three';
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url);const f=u==='/model.glb'?glb:u.startsWith('/three/')?path.join(three,u.slice(7)):path.join('viewer','face.html');r.writeHead(200,{'content-type':f.endsWith('.glb')?'model/gltf-binary':f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':'text/html'});fs.createReadStream(f).pipe(r);}).listen(8097);
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:520,height:520}});
p.on('pageerror',e=>console.error('pageerror',e.message));
await p.goto('http://localhost:8097/');await p.waitForFunction(()=>window.ready,null,{timeout:90000});console.log(JSON.stringify(await p.evaluate(()=>window.info)).slice(0,200));
for(const [i,j] of JSON.parse(jobs).entries()){const hp=await p.evaluate(x=>window.shot(x),j);if(!i)console.log('head',hp);await p.screenshot({path:`${out}-${j.name||i}.png`});}await b.close();srv.close();
