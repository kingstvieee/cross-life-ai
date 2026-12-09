import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {WORK_TOOLS, workTool, parseCadToCents, formatCad, formatHours, parseClock, isIsoDay, workMessage} from '../lib/staarwardd/work-tools.ts';
import {sceneAction} from '../src/scene-events.ts';
import {inspectWalkProxyBytes, TEN_WORLD_SHA, TEN_WORLD_WALK_PROXY_SHA} from '../scene-src/internal-ten-world-qa.mjs';
import {createHash} from 'node:crypto';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const scene = await read('../scene-src/worlds.js');

test('B257 the nine STAAR Work tools carry the locked artwork names and each one has a screen', async () => {
  assert.deepEqual(WORK_TOOLS.map(t => t.name), ['Schedule & Shifts', 'Projects & Tasks', 'Calendar & Meetings', 'Financial Command (CAD)', 'Documents & Files',
    'AI Workforce', 'Employer / HR', 'Import Work Info', 'Set Up Manually']);
  assert.equal(workTool('finance').group, 'tools');
  assert.equal(workTool('nope'), null);
  const screen = await read('../app/work-tools.tsx');
  for (const id of ['schedule', 'projects', 'finance', 'documents', 'workforce', 'import']) assert.match(screen, new RegExp(`entry\\.id === '${id}'`));
  assert.match(screen, /entry\.id === 'calendar'\) return <Redirect href=\{\{ pathname: '\/connections', params: \{ world: 'work' \} \}/);
  assert.match(screen, /Sign in with your own account to use/);
  const env = await read('../app/environment.tsx');
  assert.match(env, /world === 'work' && \(\['tools', 'connect'\] as const\)/);
});

test('B257 money is integer cents in CAD; clocks and dates are validated before they are sent', () => {
  assert.equal(parseCadToCents('1,234.56'), 123456);
  assert.equal(parseCadToCents('$45'), 4500);
  assert.equal(parseCadToCents('12.5 CAD'), 1250);
  for (const bad of ['0', '-5', '12.345', 'abc', '', '1e5']) assert.equal(parseCadToCents(bad), null, bad);
  assert.equal(formatCad(307951), '$3,079.51 CAD');
  assert.equal(formatCad(-5), '-$0.05 CAD');
  assert.equal(formatHours(1200), '20 h 00 min');
  assert.equal(parseClock('9:00 am'), '09:00');
  assert.equal(parseClock('12:05 am'), '00:05');
  assert.equal(parseClock('5:30 PM'), '17:30');
  assert.equal(parseClock('17:00'), '17:00');
  for (const bad of ['noon', '24:00', '13:00 pm', '9']) assert.equal(parseClock(bad), null, bad);
  assert.equal(isIsoDay('2028-02-29'), true);
  assert.equal(isIsoDay('2026-02-29'), false);
  assert.equal(workMessage('document_too_large', 'x'), 'Files can be up to 5 MB.');
  assert.equal(workMessage('<script>', 'fallback'), 'fallback');
});

test('B257 3D Work tiles open their tools through local navigation only', () => {
  const ev = action => ({source: 'staar-scene-v1', type: 'select', world: 'work', action});
  for (const id of ['schedule', 'projects', 'calendar', 'finance', 'documents', 'workforce', 'employer', 'import', 'setup'])
    assert.equal(sceneAction(ev('tool:' + id), 'work'), 'tool:' + id);
  assert.equal(sceneAction(ev('tool:https://evil.example'), 'work'), null);
  assert.equal(sceneAction({...ev('tool:finance'), world: 'home'}, 'home'), null);
  // the rebuilt room: artwork names on cards and tiles, no executive chair, backdrop never a standing surface
  for (const label of ["'My\\nEmployment'", "'Schedule\\n& Shifts'", "'Financial\\nCommand','tool:finance','(CAD)'", "'AI\\nWorkforce','tool:workforce','Guardian + Agents'", "'Set Up\\nManually','tool:setup'"])
    assert.ok(scene.includes(label), label);
  assert.match(scene, /node\.userData\.staarBackdrop( \|\| node\.userData\.staarArchitecturalGlazing \|\| node\.userData\.staarLightingOnly)?\) return; \/\/ sky, lake and far shore are not the room/);
  assert.doesNotMatch(scene, /function work\(\) \{shell\(true\);plinth\(0,-1,3\.8\)/);
});

test('B257 walkable rooms use a 1.9 m Guardian; the hub entrance and camera-only rooms keep 3.65 m', () => {
  assert.match(scene, /const WALKABLE_ROOM_GUARDIAN_M = 1\.9, HEROIC_GUARDIAN_M = 3\.65, HEROIC_BODY_RADIUS = \.42;/);
  assert.match(scene, /const standHeight=roomGuardian&&walkableWorld \? WALKABLE_ROOM_GUARDIAN_M\*walkableWorld\.scale : \(internal && immersiveHub \? 3\.15 : HEROIC_GUARDIAN_M\);/);
  assert.match(scene, /walkableWorld=\{scale\};/);
  // his own walk ends before the walker's capsule
  assert.match(scene, /const keep=roomGuardianBodyRadius\+walker\.radius\+\.3;/);
  // a control counts as covered when any part of it is behind him
  assert.match(scene, /for \(const \[ox, oy\] of \[\[0, 0\], \[-hx, 0\], \[hx, 0\], \[0, -hy\], \[0, hy\]\]\)/);
});

test('B257 a walk proxy is used only when pinned, names the pinned world and carries only collision roles', () => {
  assert.deepEqual(TEN_WORLD_WALK_PROXY_SHA, {});
  const glb = extras => {
    const json = Buffer.from(JSON.stringify({asset: {version: '2.0'}, extras, meshes: [{}, {}],
      nodes: [{mesh: 0, extras: {staarCollisionRole: 'walkable'}}, {mesh: 1, extras: {staarCollisionRole: 'solid'}}]}));
    const pad = Buffer.alloc((4 - json.length % 4) % 4, ' ');
    const body = Buffer.concat([json, pad]);
    const out = Buffer.alloc(20 + body.length + 12); out.write('glTF', 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(body.length, 12); out.write('JSON', 16); body.copy(out, 20);
    out.writeUInt32LE(4, 20 + body.length); out.write('BIN\0', 24 + body.length);
    return out;
  };
  const good = {schema: 'staar-private-walk-proxy-v1', worldKey: 'work-command', sourceWorldSha256: TEN_WORLD_SHA['work-command'], deviceCertified: false, worldFinalApproved: false};
  const bytes = glb(good), sha = createHash('sha256').update(bytes).digest('hex');
  assert.throws(() => inspectWalkProxyBytes(bytes, 'work-command'), /private_walk_proxy_unpinned_work-command/);
  assert.equal(inspectWalkProxyBytes(bytes, 'work-command', {pins: {'work-command': sha}}), sha);
  assert.throws(() => inspectWalkProxyBytes(glb({...good, sourceWorldSha256: 'f'.repeat(64)}), 'work-command', {pins: {'work-command': sha}}), /unmatched_source/);
  assert.throws(() => inspectWalkProxyBytes(glb({...good, worldFinalApproved: true}), 'work-command'), /unmatched_source/);
  assert.throws(() => inspectWalkProxyBytes(Buffer.alloc(500), 'work-command'), /invalid_header/);
});
