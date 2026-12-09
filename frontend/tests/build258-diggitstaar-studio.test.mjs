import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {STUDIO_TOOLS, STUDIO_GROUPS, studioTool, clockSeconds, normalizeHex, parseHours, studioMessage} from '../lib/staarwardd/studio-tools.ts';
import {sceneAction} from '../src/scene-events.ts';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const scene = await read('../scene-src/worlds.js');
const room = scene.slice(scene.indexOf('  function diggitstaar() {'), scene.indexOf('  function studio() {'));

test('B258 every control on the locked DIGGITSTAAR studio artwork is a studio tool with its exact name', async () => {
  assert.deepEqual(STUDIO_TOOLS.map(t => t.name), ['Gmail Connect', 'Generate Video', 'Generate Images', 'Write Scripts', 'Voice & Narration', 'Design & Brand',
    'Campaign Builder', 'Edit & Animate', 'Project Workflow', 'Leads & Opportunities', 'Tools & Integrations', 'Dashboard', 'Projects', 'Workload', 'Calendar',
    'Assets', 'Analytics', 'Team', 'Visit DIGGITSTAAR.com']);
  assert.deepEqual(STUDIO_GROUPS.map(g => g.name), ['Gmail Connect', 'AI Content Creation', 'Production', 'Studio']);
  assert.equal(new Set(STUDIO_TOOLS.map(t => t.id)).size, STUDIO_TOOLS.length);
  assert.equal(studioTool('brand').name, 'Design & Brand');
  assert.equal(studioTool('nope'), null);
  const screen = await read('../app/studio-tools.tsx');
  for (const tool of STUDIO_TOOLS.filter(t => t.id !== 'website')) assert.match(screen, new RegExp(`id === '${tool.id}'`), tool.id);
  assert.match(screen, /<WebsiteTool onOpen=\{open\} \/>/);
  assert.match(screen, /Sign in with your own account to use/);
  const env = await read('../app/environment.tsx');
  assert.match(env, /world === 'diggitstaar' && user && !user\.is_demo && STUDIO_GROUPS\.map/);
  // the private studio master stays a private-lane asset: web and ordinary builds still never bundle it
  assert.match(await read('../components/staarwardd/diggitstaar-studio-source.ts'), /const diggitstaarStudio: number \| null = null;/);
});

test('B258 the DIGGITSTAAR room sends only the listed studio tool actions, as local navigation', () => {
  const ev = action => sceneAction({source: 'staar-scene-v1', type: 'select', world: 'diggitstaar', action}, 'diggitstaar');
  for (const tool of STUDIO_TOOLS) assert.equal(ev('tool:' + tool.id), 'tool:' + tool.id, tool.id);
  for (const bad of ['tool:delete', 'tool:gmail/send', 'tool:', 'https://diggitstaar.com', 'tool:schedule']) assert.equal(ev(bad), null, bad);
  assert.equal(sceneAction({source: 'staar-scene-v1', type: 'select', world: 'work', action: 'tool:gmail'}, 'work'), null);
});

test('B258 the rebuilt room follows the artwork: every named control, both layouts, no invented counts', () => {
  for (const [label, action] of [['Gmail Connect', 'tool:gmail'], ['Edit & Animate', 'tool:editor'], ['Project Workflow', 'tool:workflow'], ['Leads & Opportunities', 'tool:leads'],
    ['Tools & Integrations', 'tool:integrations'], ['DIGGITSTAAR Studio Portal', 'tool:dashboard'], ['Visit DIGGITSTAAR.com', 'tool:website']]) {
    assert.ok(room.includes(`'${label}','${action}'`), label);
  }
  for (const [label, action] of [['Generate\\nVideo', 'tool:video'], ['Generate\\nImages', 'tool:images'], ['Write\\nScripts', 'tool:scripts'], ['Voice &\\nNarration', 'tool:voice'],
    ['Design &\\nBrand', 'tool:brand'], ['Campaign\\nBuilder', 'tool:campaign']]) assert.ok(room.includes(`['${label}','`) && room.includes(`'${action}'`), label);
  for (const [label, action] of [['Dashboard', 'tool:dashboard'], ['Projects', 'tool:projects'], ['Workload', 'tool:workload'], ['Calendar', 'tool:calendar'], ['Assets', 'tool:assets'],
    ['Analytics', 'tool:analytics'], ['Team', 'tool:team']]) assert.ok(room.includes(`['${label}',`) && room.includes(`'${action}'`), label);
  for (const stage of ['Brief & Prep', 'Content Creation', 'Edit & Animate', 'Client Review', 'Deliver & Archive']) assert.ok(room.includes(`'${stage}'`), stage);
  for (const row of ['Inbox', 'Client Requests', 'Projects & Briefs', 'Collaborations', 'Opportunities', 'New Leads', 'Active Opportunities', 'Proposals Sent', 'In Negotiation']) assert.ok(room.includes(`'${row}'`), row);
  assert.match(room, /const portrait=innerWidth<innerHeight\*\.9;/);
  assert.match(room, /barOnly:true/);
  // the artwork's numbers (128, 24, 16, 7, 12, 42, 17, 9, 6) are never painted as if they were data
  for (const n of ['(128)', '(24)', "'42'", "'17'"]) assert.ok(!room.includes(n), n);
  assert.match(room, /Label counts · read-only/);
  // the artwork's own brand marks are not copied: generic tiles with plain names for third-party tools
  assert.match(room, /\['Pr','Ae','Ps','Resolve','ChatGPT','Canva','Drive','More'\]/);
  assert.ok(!/gmail.*logo|google.*logo/i.test(room));
});

test('B258 studio helpers: timings, colours and hours are checked before they are sent', () => {
  assert.equal(clockSeconds(3.5), '0:03.5');
  assert.equal(clockSeconds(25.5), '0:25.5');
  assert.equal(clockSeconds(60), '1:00');
  assert.equal(normalizeHex('d4af37'), '#D4AF37');
  assert.equal(normalizeHex('#0b0f1a'), '#0B0F1A');
  for (const bad of ['gold', '#fff', '#12345g', '']) assert.equal(normalizeHex(bad), null, bad);
  assert.equal(parseHours('12'), 12);
  assert.equal(parseHours('12 h'), 12);
  assert.equal(parseHours('81', 80), null);
  for (const bad of ['1.5', '-2', 'many']) assert.equal(parseHours(bad), null, bad);
  assert.equal(studioMessage('website_must_be_https_link', 'x'), 'The website must start with https://');
  assert.equal(studioMessage('unknown_detail', 'fallback'), 'fallback');
});

test('B258 Gmail Connect asks Google for the label permission only and never treats it as mail access', async () => {
  const ui = await read('../components/staarwardd/studio-modules.tsx');
  assert.match(ui, /const GMAIL_SCOPE = 'https:\/\/www\.googleapis\.com\/auth\/gmail\.labels';/);
  assert.match(ui, /url\.hostname !== 'accounts\.google\.com' \|\| url\.searchParams\.get\('scope'\) !== GMAIL_SCOPE/);
  assert.match(ui, /never a message, subject, sender or attachment/);
  // studio screens never claim a render, a post or an AI result that did not happen
  assert.match(ui, /Spec ready · not rendered/);
  assert.match(ui, /No social account is connected, so nothing is posted\./);
  assert.match(ui, /not written by AI/);
  const connections = await read('../app/connections.tsx');
  assert.match(connections, /\(world === 'work' \|\| world === 'diggitstaar'\) && (!selectedTool && )?<ProviderConnections/);
});
