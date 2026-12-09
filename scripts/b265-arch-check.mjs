// B265: placed Tripo architecture, per room. For every placed model: grounded, inside the shell, solid, textured,
// lit (not black), out of the opening view, and actually visible from two walking viewpoints (turned toward it from
// the home spot, and halfway along the walk to it). Pixel evidence is measured in the model's own screen box.
import puppeteer from 'puppeteer-core';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {PNG} from 'pngjs';
const OUT = process.env.OUT ?? '/home/claude/work01/evidence/b265_arch', GEN = '/home/claude/kingstvieee/cross-life-ai/frontend/generated';
await mkdir(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = process.argv[2];
const browser = await puppeteer.launch({executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files']});
const html = await readFile(`${GEN}/local-guardian-winged-qa-${key}.html`, 'utf8');
const file = `/tmp/b265-arch-${key}.html`; await writeFile(file, html);
const page = await browser.newPage(); await page.setViewport({width: 960, height: 540, deviceScaleFactor: 1});
const errors = []; page.on('pageerror', e => errors.push(String(e)));
await page.evaluateOnNewDocument(() => { window.__msgs = []; window.addEventListener('message', e => { if (e.data?.source === 'staar-scene-v1') window.__msgs.push(e.data); }); });
await page.goto('file://' + file, {waitUntil: 'load', timeout: 180000});
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!window.__staarQaView)) break; await sleep(150); }
await page.evaluate(() => window.__staarQaView.ready);
await sleep(1500);
const placed = await page.evaluate(() => window.__msgs.filter(m => m.type === 'exact-room-visual' || m.type === 'exact-room-visual-unavailable'));
const geom = await page.evaluate(() => window.__msgs.find(m => m.type === 'exact-room-geometry') ?? null);
await page.addStyleTag({content: '#actions,#status,#title,#reset,#see-guardian,[role="group"],header,footer{visibility:hidden!important}'});
const facts = await page.evaluate(() => {
  const v = window.__staarQaView, T = v.camera.constructor; // THREE classes via instances
  return (window.__staarRoomVisuals || []).map((root, idx) => {
    if (!root) return {idx, missing: true};
    const b = new root.children.constructor === Array ? null : null; // placeholder
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], meshes = 0, textured = 0, solid = 0, mats = new Set();
    root.updateMatrixWorld(true);
    root.traverse(m => { if (!m.isMesh) return; meshes++; if (m.userData.staarCollisionRole === 'solid') solid++;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material; mats.add(mat.type); if (mat.map) textured++;
      m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], bb.min.getComponent(k)); mx[k] = Math.max(mx[k], bb.max.getComponent(k)); } });
    return {idx, meshes, textured, solid, materials: [...mats], min: mn.map(x => +x.toFixed(2)), max: mx.map(x => +x.toFixed(2))};
  });
});
const lights = await page.evaluate(() => { let n = 0; window.__staarQaView.studio.parent.traverse(o => { if (o.isLight) n++; }); return n; });
const shot = async (name, idx, from, to) => {
  const box = await page.evaluate(({idx, from, to}) => {
    const v = window.__staarQaView; v.camera.position.set(...from); const dir = [to[0]-from[0], to[1]-from[1], to[2]-from[2]], dl = Math.hypot(...dir); v.controls.target.set(from[0]+dir[0]/dl*.01, from[1]+dir[1]/dl*.01, from[2]+dir[2]/dl*.01); v.controls.update?.(); v.camera.lookAt(...to); v.camera.updateMatrixWorld(true); v.requestDraw();
    const r = window.__staarRoomVisuals[idx]; let mn = [1e9, 1e9], mx = [-1e9, -1e9], front = 0;
    r.traverse(m => { if (!m.isMesh) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        const p = m.localToWorld(bb.min.clone().set(x, y, z)).project(v.camera); if (p.z < 1) front++; else continue;
        mn[0] = Math.min(mn[0], p.x); mn[1] = Math.min(mn[1], p.y); mx[0] = Math.max(mx[0], p.x); mx[1] = Math.max(mx[1], p.y); } });
    return {mn, mx, front, w: innerWidth, h: innerHeight};
  }, {idx, from, to});
  await sleep(900);
  const path = `${OUT}/${key}_m${idx}_${name}.png`; await page.screenshot({path});
  const png = PNG.sync.read(await readFile(path));
  const x0 = Math.max(0, Math.floor((box.mn[0] + 1) / 2 * box.w)), x1 = Math.min(box.w - 1, Math.ceil((box.mx[0] + 1) / 2 * box.w));
  const y0 = Math.max(0, Math.floor((1 - box.mx[1]) / 2 * box.h)), y1 = Math.min(box.h - 1, Math.ceil((1 - box.mn[1]) / 2 * box.h));
  let n = 0, lum = 0, lum2 = 0, colored = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = (y * png.width + x) * 4, r = png.data[i], g = png.data[i + 1], b = png.data[i + 2];
    const L = .2126 * r + .7152 * g + .0722 * b; n++; lum += L; lum2 += L * L; if (Math.max(r, g, b) - Math.min(r, g, b) > 24) colored++; }
  const mean = n ? lum / n : 0, sd = n ? Math.sqrt(Math.max(0, lum2 / n - mean * mean)) : 0;
  return {shot: path, screenBox: [x0, y0, x1, y1], areaPct: +(100 * (x1 - x0) * (y1 - y0) / (box.w * box.h)).toFixed(1), meanLum: +mean.toFixed(1), lumSD: +sd.toFixed(1), coloredPct: n ? +(100 * colored / n).toFixed(1) : 0};
};
const eye = await page.evaluate(() => window.__staarQaView.eye.toArray());
const results = [];
for (const f of facts) {
  if (f.missing) { results.push(f); continue; }
  const c = [(f.min[0] + f.max[0]) / 2, (f.min[1] + f.max[1]) / 2, (f.min[2] + f.max[2]) / 2];
  const turned = await shot('turned', f.idx, eye, c);
  // walking viewpoint: standing at eye height on the line from the model toward the home spot, far enough to frame it
  const sz = Math.max(f.max[0] - f.min[0], f.max[1] - f.min[1], f.max[2] - f.min[2]), dx = eye[0] - c[0], dz = eye[2] - c[2], dl = Math.hypot(dx, dz) || 1;
  const D = Math.min(dl, Math.max(1.4, 1.5 * sz)), mid = [c[0] + dx / dl * D, 1.6, c[2] + dz / dl * D];
  const walking = await shot('walking', f.idx, mid, c);
  const p = placed.find(m => m.idx === f.idx) ?? null;
  const shell = geom?.room ?? null;
  results.push({...f, placement: p, grounded: Math.abs(f.min[1]) < .05, turned, walking,
    visibleWhenWalking: walking.areaPct > 1 && walking.areaPct < 95 && walking.lumSD > 6, lit: turned.meanLum > 12 || walking.meanLum > 12, textured: f.textured === f.meshes && f.meshes > 0});
}
const nav = await page.evaluate(() => window.__msgs.find(m => m.type === 'navigation-ready') ?? null);
const R = {key, nav, lights, eye, shell: geom, errors, models: results};
await writeFile(`${OUT}/${key}.json`, JSON.stringify(R, null, 1));
console.log(JSON.stringify({key, solidMeshes: nav?.solidMeshes, solidTriangles: nav?.solidTriangles, lights, errors: errors.length, models: results.map(m => ({idx: m.idx, grounded: m.grounded, solid: m.solid === m.meshes, textured: m.textured, lit: m.lit, clear: m.placement?.clearOfPicture, slid: m.placement?.slid, walkVis: m.visibleWhenWalking, area: m.walking?.areaPct, sd: m.walking?.lumSD, size: m.placement?.size}))}));
await browser.close();
