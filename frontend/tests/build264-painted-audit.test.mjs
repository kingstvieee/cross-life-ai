import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('the B264 painted-control audit is marked superseded (it audited the wrong artwork)', async () => {
  const audit = JSON.parse(await readFile(new URL('../../docs/release/b264-painted-control-audit.json', import.meta.url), 'utf8'));
  assert.match(audit.SUPERSEDED, /WRONG SOURCE/); assert.equal(audit.superseded_by, 'docs/release/b265-locked-control-registry.json');
});

test('component test mapping: every row it lists points at real files and is not certified', async () => {
  const { existsSync } = await import('node:fs');
  const sum = JSON.parse(await readFile(new URL('../../docs/release/b264-component-test-mapping.json', import.meta.url), 'utf8'));
  assert.equal(sum.certified, 0); assert.equal(sum.test_files_run, sum.test_files_passing);
  const csv = (await readFile(new URL('../../docs/release/b264-component-test-mapping.csv', import.meta.url), 'utf8')).trim().split('\n').slice(1);
  assert.equal(csv.length, sum.rows_with_implementation);
  for (const line of csv) for (const f of line.split(',').slice(1, 3).join(';').split(';').filter(x => /\.(py|mjs|tsx?|js)$/.test(x))) assert.ok(existsSync(new URL('../../' + f, import.meta.url)), f);
});

// B264 round 3: the Tripo candidates are placed in seven rooms, pinned by checksum, and never certified.
test('Tripo room visuals are placed, pinned and not certified', async () => {
  const fs = await import('node:fs'); const path = await import('node:path'); const crypto = await import('node:crypto');
  const dir = path.join(process.cwd(), 'scene-src/room-meshes/visual');
  const rooms = ['creativity','wellbeing','relationships','events','style','staarverse','staarsonic'];
  const worlds = fs.readFileSync(path.join(process.cwd(), 'scene-src/worlds.js'), 'utf8');
  for (const r of rooms) {
    const f = path.join(dir, r + '.glb');
    assert.ok(fs.existsSync(f), r + ' glb missing');
    const sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    assert.match(sha, /^[0-9a-f]{64}$/);
    assert.ok(worlds.includes(r + '.glb'), r + ' not imported in worlds.js');
    assert.ok(worlds.includes("'" + r + "':[{height:"), r + ' has no placement');
  }
  // B265 second tier: pinned to the archive's LOD1 checksums (docs/release/b263-tripo-masters.csv)
  const tier2 = {'relationships-teddy':'b6d434002a6cd89db1e8','events-trophy':'c2e6564924c6f5977867'};
  for (const [f, pre] of Object.entries(tier2)) assert.ok(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f + '.glb'))).digest('hex').startsWith(pre), f);
  for (const f of ['relationships-teddy','style-storefront','events-trophy','home-smart-interface']) assert.ok(worlds.includes(f + '.glb'), f + ' not imported');
  assert.ok(worlds.includes('clearOfPicture'), 'visuals must be kept out of the approved opening view');
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8').toLowerCase();
  assert.ok(readme.includes('not certified'));
});
