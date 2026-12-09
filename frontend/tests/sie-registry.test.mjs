import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// SIE 2.0 H03: the component registry keeps every original ID, assigns layers only from evidence, certifies nothing.
test('SIE registry validates against the B265 ledger', () => {
  const script = fileURLToPath(new URL('../../scripts/sie-registry.py', import.meta.url));
  const out = JSON.parse(execFileSync('python3', [script, 'validate'], { encoding: 'utf8' }).trim().split('\n')[0]);
  assert.equal(out.components, 805);
  assert.equal(out.errors, 0);
});
