import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// B265: a Field placed straight in a column (Ask Guardian card, tool panels) must not take a fixed main-axis basis,
// which became a fixed height and pushed the card's buttons over the tool chips (seen at 375-1920 px wide).
test('Field leaves its height to its content in a column', async () => {
  const src = await readFile(new URL('../components/staarwardd/work-modules.tsx', import.meta.url), 'utf8');
  const field = src.slice(src.indexOf('export function Field'), src.indexOf('export const Row'));
  assert.match(field, /flexBasis: 'auto'/);
  assert.doesNotMatch(field, /flexBasis: wide \? '100%' : 150/);
});
