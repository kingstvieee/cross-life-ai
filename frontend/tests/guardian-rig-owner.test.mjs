import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuardianRigOwner } from '../src/guardian-rig-owner.ts';

const hubHash = 'a'.repeat(64);
const roomHash = 'b'.repeat(64);
test('the destination owns alignment after handoff; stale Hub events and cleanup cannot clear it', async () => {
  const applied = [];
  const rig = createGuardianRigOwner(hash => applied.push(hash));
  const releaseHub = rig.acquire('hub-session');
  assert.equal(rig.register('hub-session', hubHash), true);
  const releaseRoom = rig.acquire('room-session');
  assert.equal(rig.register('hub-session', hubHash), false);
  assert.equal(rig.register('room-session', 'bad'), false);
  assert.equal(rig.register('room-session', roomHash), true);
  releaseHub();
  await Promise.resolve();
  assert.deepEqual(applied, [hubHash, roomHash]);
  assert.equal(rig.owns('room-session'), true);
  releaseRoom();
  await Promise.resolve();
  assert.deepEqual(applied, [hubHash, roomHash, null]);
});

test('same-rig synchronous handoff does not issue a null alignment between scenes', async () => {
  const applied = [];
  const rig = createGuardianRigOwner(hash => applied.push(hash));
  const release = rig.acquire('hub');
  rig.register('hub', hubHash);
  release();
  rig.acquire('room');
  rig.register('room', hubHash);
  await Promise.resolve();
  assert.deepEqual(applied, [hubHash, hubHash]);
});
