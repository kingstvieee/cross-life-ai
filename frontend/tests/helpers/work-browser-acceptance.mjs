import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {workControls,workDestination} from '../../scene-src/work-controls.js';
import {sceneAction} from '../../src/scene-events.ts';
export async function runWorkBrowserAcceptance(){
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const spec=process.env.STAAR_PUPPETEER_MODULE;
 const {default:puppeteer}=await import(spec?pathToFileURL(resolve(spec)).href:'puppeteer-core');
 execFileSync(process.execPath,['scene-src/build.mjs'],{cwd:root,env:process.env,stdio:'pipe'});
 const browser=await puppeteer.launch({executablePath:process.env.STAAR_CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1024,height:768});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.evaluateOnNewDocument(()=>{window.qaEvents=[];window.addEventListener('message',e=>{if(e.source===window&&e.data?.source==='staar-scene-v1')window.qaEvents.push(e.data)});});
  await page.goto(pathToFileURL(resolve(root,'generated/local-work-architecture-review.html')).href,{waitUntil:'load',timeout:60000});
  await page.waitForFunction(()=>window.qaEvents.some(e=>e.type==='navigation-ready'),{timeout:60000});
  const size=await page.$eval('canvas',c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}});
  const results=[];
  for(const [i,c] of workControls.entries()){
   const col=i%3,row=Math.floor(i/3),aspect=size.width/size.height,cw=aspect*.88/3,ch=Math.min(.42/5,cw*.25);
   const x=size.x+size.width*(.5+(col-1)*cw/aspect),y=size.y+size.height*(.5-((4-row)*ch*1.12-.29));
   const before=await page.evaluate(()=>window.qaEvents.length);await page.mouse.click(x,y);
   await page.waitForFunction(n=>window.qaEvents.slice(n).some(e=>e.type==='select'),{timeout:5000},before).catch(()=>{});
   const events=await page.evaluate(n=>window.qaEvents.slice(n),before),selected=events.filter(e=>e.type==='select');
   const action=selected.length===1?sceneAction(selected[0],'work'):null,route=workDestination(action,true),denied=workDestination(action,false);
   results.push({id:c.id,actual:action,selectionCount:selected.length,route,denied});
  }
  if(errors.length)throw new Error('Browser errors: '+errors.join('; '));return results;
 }finally{await browser.close();}
}
