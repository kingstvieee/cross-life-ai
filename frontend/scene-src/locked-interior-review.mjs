import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { inspectWorldGeometry } from './approved-world-assets.mjs';
import { interiorTools } from './navigation.js';

const entries = [
  { id: 'home', key: 'home-residence' },
  { id: 'creativity', key: 'creativity-dream' },
  { id: 'diggitstaar', key: 'diggitstaar-workstation' },
];
export const LOCKED_INTERIOR_REVIEW_KEYS = Object.fromEntries(entries.map(({ id, key }) => [id, key]));

export function validateLockedInteriorReview(bytes, receipt, entry) {
  const scene = inspectWorldGeometry(bytes, entry);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (receipt?.schema !== 'staar-locked-interior-review-v1' ||
      receipt.worldKey !== entry.key || receipt.modelSha256 !== digest ||
      typeof receipt.designEvidenceId !== 'string' || !receipt.designEvidenceId.trim()) {
    throw new Error('Locked interior review identity mismatch: ' + entry.key);
  }
  const nav = scene.extras?.staarNavigationCandidate;
  const validPoint = point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
  const usableNodes = (scene.nodes ?? []).filter(node =>
    Number.isInteger(node.mesh) && scene.meshes[node.mesh]?.primitives?.length);
  const roles = new Set(usableNodes.map(node => node.extras?.staarCollisionRole));
  if (!validPoint(nav?.testedFreeStart ?? nav?.spawnFixture) ||
      !Array.isArray(nav?.routePointsM) || nav.routePointsM.length < 2 ||
      !nav.routePointsM.every(validPoint) || !Number.isFinite(nav.capsuleRadiusM) ||
      !roles.has('solid') || !roles.has('walkable')) {
    throw new Error('Locked interior needs authored walking geometry: ' + entry.key);
  }
  const actions = (scene.nodes ?? []).map(node => node.extras?.staarAction).filter(Boolean);
  const expectedActions = interiorTools(entry.id).map(([, action]) => action);
  if (actions.length !== expectedActions.length || !expectedActions.every(action => actions.includes(action))) {
    throw new Error('Locked interior needs its registered tool controls: ' + entry.key);
  }
  return { modelSha256: digest, glbBase64: bytes.toString('base64') };
}

export async function loadLockedInteriorReview(root) {
  const dir = path.join(root, 'assets', 'locked-interior-review');
  const results = await Promise.allSettled(entries.map(async entry => {
    const [bytes, json] = await Promise.all([
      readFile(path.join(dir, entry.key + '.glb')),
      readFile(path.join(dir, entry.key + '.json'), 'utf8'),
    ]);
    return [entry.key, validateLockedInteriorReview(bytes, JSON.parse(json), entry)];
  }));
  const missing = entries.filter((_, index) => results[index].status === 'rejected' &&
    results[index].reason?.code === 'ENOENT');
  if (missing.length) throw new Error('Missing locked interior exports: ' + missing.map(entry => entry.key).join(', '));
  const loaded = results.map(result => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
  if (new Set(loaded.map(([, asset]) => asset.modelSha256)).size !== entries.length) {
    throw new Error('Locked interior review requires distinct room geometry');
  }
  return Object.fromEntries(loaded);
}
