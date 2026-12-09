// B265: responsive and Guardian UI checks on the real web export served by the local stack (real backend, mongomock).
// Per viewport: room tools, Work tools and Studio tools screens render without horizontal overflow and show their key
// controls. Then the Guardian path end to end: run a tool through Guardian before permission (403 hint shown), grant
// room permission, run again, and confirm the receipt exists on the server.
import puppeteer from 'puppeteer-core';
import {writeFile, mkdir} from 'node:fs/promises';
const BASE = 'http://127.0.0.1:8011', OUT = process.env.OUT ?? '/home/claude/work01/evidence/b265_ui';
await mkdir(OUT, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const VIEWS = [['iphone-se', 375, 667, 2], ['iphone-pro-max', 430, 932, 3], ['ipad', 768, 1024, 2], ['laptop', 1280, 800, 1], ['desktop', 1920, 1080, 1]];
const SCREENS = [['room-tools-wellbeing', '/room-tools?world=wellbeing', 'Approve and run with Guardian'], ['room-tools-work', '/room-tools?world=work', 'Approve and run with Guardian'],
  ['room-tools-diggitstaar', '/room-tools?world=diggitstaar', 'Approve and run with Guardian'], ['work-tools', '/work-tools', 'Guardian planning tools'], ['studio-tools', '/studio-tools', 'Guardian planning tools']];
const R = {responsive: [], guardian: {}};
const open = async (path, vw, vh, dsf) => {
  const page = await browser.newPage(); await page.setViewport({width: vw, height: vh, deviceScaleFactor: dsf});
  await page.evaluateOnNewDocument(() => { localStorage.setItem('staar_session_token', 'qa-owner-token'); });
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  await page.goto(BASE + path, {waitUntil: 'networkidle2', timeout: 120000});
  for (let i = 0; i < 40; i++) { const film = await page.evaluate(() => document.body.innerText.includes('Play with sound')); if (!film) { if (i) await sleep(600); break; }
    await page.evaluate(() => [...document.querySelectorAll('*')].find(e => e.children.length === 0 && e.textContent.trim() === 'Skip')?.click()); await sleep(500); }
  await sleep(1500); return {page, errors};
};
for (const [vname, w, h, dsf] of VIEWS) for (const [sname, path, needle] of SCREENS) {
  const {page, errors} = await open(path, w, h, dsf);
  const m = await page.evaluate(needle => ({scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    hasNeedle: document.body.innerText.includes(needle), textLen: document.body.innerText.length,
    overlappingControls: (() => { const els = [...document.querySelectorAll('[role="button"],button,input,textarea')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
      const dock = e => { if (/Guardian voice|Guardian conversation|microphone for Guardian/i.test(e.getAttribute('aria-label') || '')) return true; for (let n = e; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; }; const out = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a) || dock(a) || dock(b)) continue;
        const r = a.getBoundingClientRect(), q = b.getBoundingClientRect(); const ix = Math.min(r.right, q.right) - Math.max(r.left, q.left), iy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
        if (ix > 2 && iy > 2) out.push([(a.innerText || a.getAttribute('aria-label') || '').slice(0, 30), (b.innerText || b.getAttribute('aria-label') || '').slice(0, 30)]); } return out; })(),
    offscreenButtons: [...document.querySelectorAll('[role="button"],button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).length}), needle);
  if (vname === 'iphone-se' || vname === 'desktop') await page.screenshot({path: `${OUT}/${sname}_${vname}.png`});
  R.responsive.push({view: vname, screen: sname, ...m, noHorizontalOverflow: m.scrollW <= m.innerW + 1, errors});
  await page.close();
}
// Guardian path, in the Wellbeing room: ask in words, run before permission (hint), allow the room, run again
{
  const {page, errors} = await open('/room-tools?world=wellbeing', 430, 932, 2);
  const tap = async t => { const ok = await page.evaluate(t => { const b = [...document.querySelectorAll('[role=button],button')].find(e => e.innerText.trim() === t); if (!b) return false; b.scrollIntoView({block: 'center'}); b.click(); return true; }, t); await sleep(2200); return ok; };
  const api = (path, opts = {}) => page.evaluate(async ({path, opts}) => { const r = await fetch(path, {...opts, headers: {'Content-Type': 'application/json', Authorization: 'Bearer qa-owner-token'}}); return {status: r.status, body: await r.json().catch(() => null)}; }, {path, opts});
  await api('/api/guardian/orchestrate/grants', {method: 'POST', body: JSON.stringify({world: 'wellbeing', granted: false})});
  const before = (await api('/api/guardian/orchestrate/receipts')).body;
  const inp = await page.$('input[aria-label="What do you want?"]'); await inp.click(); await inp.type('help me with a breathing exercise'); await sleep(300);
  R.guardian.find = await tap('Find the tool'); R.guardian.planText = (await page.evaluate(() => document.body.innerText)).match(/I would use [^.]*\./)?.[0] ?? null;
  R.guardian.firstRun = await tap('Approve and run with Guardian');
  R.guardian.permissionHint = (await page.evaluate(() => document.body.innerText)).includes('Guardian is not allowed to run tools in this room yet');
  await page.screenshot({path: `${OUT}/guardian_1_needs_permission.png`});
  R.guardian.allow = await tap('Allow Guardian in this room');
  R.guardian.runWithoutMinutes = await tap('Approve and run with Guardian');
  R.guardian.validationShown = (await page.evaluate(() => document.body.innerText)).includes('minutes must be a number');
  await tap('calm'); const mins = await page.$('input[aria-label="Minutes"]'); await mins.click(); await mins.type('5');
  R.guardian.secondRun = await tap('Approve and run with Guardian'); await sleep(1500);
  R.guardian.confirmText = (await page.evaluate(() => document.body.innerText)).match(/Done: [^\n]*/)?.[0] ?? null;
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(1200);
  await page.screenshot({path: `${OUT}/guardian_3_top_settled.png`});
  await page.screenshot({path: `${OUT}/guardian_2_ran.png`});
  const after = (await api('/api/guardian/orchestrate/receipts')).body;
  const list = x => Array.isArray(x) ? x : (x?.receipts ?? x?.items ?? []);
  R.guardian.receiptsBefore = list(before).length; R.guardian.receiptsAfter = list(after).length; R.guardian.latest = list(after)[0] ?? null; R.guardian.allStates = list(after).slice(0, R.guardian.receiptsAfter - R.guardian.receiptsBefore).map(r => r.state);
  R.guardian.errors = errors; await page.close();
}
await writeFile(`${OUT}/UI_E2E.json`, JSON.stringify(R, null, 1));
const bad = R.responsive.filter(r => !r.noHorizontalOverflow || !r.hasNeedle || r.offscreenButtons || r.overlappingControls.length || r.errors.length);
console.log(JSON.stringify({checks: R.responsive.length, failing: bad.map(b => [b.view, b.screen, b.noHorizontalOverflow, b.hasNeedle, b.offscreenButtons, b.overlappingControls.slice(0, 3), b.errors.length]), guardian: {find: R.guardian.find, plan: R.guardian.planText, hint: R.guardian.permissionHint, allow: R.guardian.allow, before: R.guardian.receiptsBefore, after: R.guardian.receiptsAfter, latest: R.guardian.latest && {tool: R.guardian.latest.tool_ref, state: R.guardian.latest.state}, validation: R.guardian.validationShown, confirm: R.guardian.confirmText, states: (R.guardian.allStates || [])}}));
await browser.close();
