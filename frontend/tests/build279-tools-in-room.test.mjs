import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const panel = read('components/staarwardd/in-room-panel.tsx');
const routes = [...panel.match(/IN_ROOM_TOOL_ROUTES = \[([\s\S]*?)\] as const/)[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]);

test('every tool the rooms open is presented over the live room', () => {
  const env = read('app/environment.tsx');
  const pushed = new Set([...env.matchAll(/router\.push\((?:\{\s*pathname:\s*)?'\/([a-z-]+)'/g)].map(m => m[1]));
  for (const p of pushed) if (p !== 'chat') assert.ok(routes.includes(p), `/${p} opens outside the room`);
  const layout = read('app/_layout.tsx');
  assert.match(layout, /IN_ROOM_TOOL_ROUTES\.map\(name => <Stack\.Screen[^>]*presentation: "transparentModal"/);
  assert.match(layout, /contentStyle: \{ backgroundColor: "transparent" \}/);
});

test('each tool page draws glass instead of an opaque page', () => {
  for (const r of routes) {
    const src = read(`app/${r}.tsx`);
    assert.match(src, /import \{ InRoomPanel as SafeAreaView \} from '@\/components\/staarwardd\/in-room-panel'/, r);
    assert.doesNotMatch(src, /from ['"]react-native-safe-area-context['"]/, r);
  }
});

test('the panel keeps the room visible, returns to it, and respects Reduce Transparency', () => {
  assert.match(panel, /export const ROOM_REVEAL = 0\.2;/);
  assert.match(panel, /accessibilityLabel="Back into the room"/);
  assert.match(panel, /router\.back\(\)/);
  assert.match(panel, /isReduceTransparencyEnabled/);
  assert.match(panel, /backgroundColor: _drop/);
});
