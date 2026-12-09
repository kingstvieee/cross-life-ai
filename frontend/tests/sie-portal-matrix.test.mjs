import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/sie-portal-matrix.mjs');
test('SIE H08: ten portals, every pinned master hash matches its file, device verification stays unknown', () => {
  const out = execFileSync('node', [script], { encoding: 'utf8' }); // exits non-zero on DRIFT
  const matches = out.match(/'match'/g) || [];
  assert.equal(matches.length, 10);
  assert.ok(!out.includes('DRIFT'));
  assert.equal((out.match(/'unknown'/g) || []).length, 10, 'no portal may be marked device-verified from the repo');
});
