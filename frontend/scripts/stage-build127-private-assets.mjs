import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || 'scene-src/assets/build127-private');
const output = path.resolve(process.argv[3] || 'src/build127-assets.ios.ts');
const EXPECTED = Object.freeze({
  'guardian-b255-winged': ['assets/guardian/guardian-b255-winged.glb', 13245812, '15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa'],
  'home-residence': ['assets/worlds/home-residence.glb', 209816, '5118f6c51b95025f512d042a96bec79955c3677a2f582b6733f80a7ac35a7596'],
  'work-command': ['assets/worlds/work-command.glb', 6037412, 'c6570c2e4647b773b5b95686f9395ad7028a0e9380aa9aadcd0985dea227f911'],
  'creativity-dream': ['assets/worlds/creativity-dream.glb', 5236332, '4d72018da0882d4d81a1af13845478c83f48d8e36d3ad1651f999ec9738a8591'],
  'wellbeing-health': ['assets/worlds/wellbeing-health.glb', 5907108, '4880bb06dcb625496521bb38d304a2a3ef451b1971c7bd4149d348df8b2014ec'],
  'relationships-realm': ['assets/worlds/relationships-realm.glb', 6343016, '0ea6b86802d855f8c7fa9a4007867103b8c9554f719b00780428c3fac2c0d85d'],
  'relationships-singles': ['assets/worlds/relationships-singles.glb', 5330248, '3ea4e3e144a1a8527db880bbf55239ab8da7bda7ef820076f9f488bcc086b577'],
  'events-village': ['assets/worlds/events-village.glb', 6400024, 'f14ceb0f8a349d9e17eb23da530c711441505499fa9c7ef3249cbb585b0bff2d'],
  'style-closet': ['assets/worlds/style-closet.glb', 6536284, '94a09808e43613fe11fcd63736def446cd16b05f2663c39920e89b02fa432cab'],
  'staarverse-universe': ['assets/worlds/staarverse-universe.glb', 6275652, '63f623723f6855509815cda95f875347237802a08dea39569dcadc55f977370a'],
  'staarsonic-studio': ['assets/worlds/staarsonic-studio.glb', 5734192, '8f8028f5cb3b40dcfb70c1f88372b22bd0c84cfa81bf7ff52ec637e874014071'],
  'diggitstaar-workstation': ['assets/worlds/diggitstaar-workstation.glb', 12729064, 'b608e762a925510a8450746bc9cb9a38c2abea6817540fe2ca83049ff0d5dedd'],
});
const SOURCE_IMAGE_SHA = 'd7f18158a91778a7f3ce97c7326b1c75afefdc792c77ab02c4fead0e3ffa659c';
// Guardian v2 (pearl white + polished gold, glowing maple leaf, no wings, no visemes yet): the owner chose it for
// the hub on 9 Dec 2026. It is decrypted from private-encrypted/ only when its Codemagic key is configured.
const GUARDIAN_V2_SHA = 'd57d05c0bef7322a4e2fa786664d8a9c8ab0161985039d42aa02ecccf254f491';
const GUARDIAN_V2_BYTES = 6941460;
// B274: found next to this script, not relative to wherever the build happens to run it from (Codemagic runs it from
// the repository root, so a cwd-relative default never saw the unlocked file and the hub silently kept the old Guardian)
const v2File = process.argv[4] ? path.resolve(process.argv[4])
  : fileURLToPath(new URL('../scene-src/assets/guardian-v2/guardian-v2-pearl-gold.glb', import.meta.url));

const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
if (manifest.schema !== 'staar-build127-private-asset-bundle-v1' || manifest.build !== '127' || manifest.version !== '1.0.4')
  throw new Error('Build 127 private manifest identity mismatch');
if (manifest.productionApproved !== false || manifest.physicalIphoneCertified !== false ||
    manifest.review_status !== 'internal_locked_design_review_not_certified')
  throw new Error('Build 127 private review status must remain uncertified');
const listed = new Map((manifest.files || []).map(item => [item.path, item]));
let total = 0;
for (const [key, [relative, bytes, sha256]] of Object.entries(EXPECTED)) {
  const file = path.join(root, relative);
  const data = await readFile(file);
  const info = await stat(file);
  const digest = createHash('sha256').update(data).digest('hex');
  if (info.size !== bytes || digest !== sha256) throw new Error(`Build 127 asset mismatch: ${key}`);
  if (data.subarray(0, 4).toString('ascii') !== 'glTF' || data.readUInt32LE(4) !== 2 || data.readUInt32LE(8) !== data.length)
    throw new Error(`Build 127 invalid GLB: ${key}`);
  const item = listed.get(relative);
  if (!item || item.bytes !== bytes || item.sha256 !== sha256) throw new Error(`Build 127 manifest row mismatch: ${key}`);
  total += bytes;
}
if (total > 82 * 1024 * 1024) throw new Error('Build 127 raw asset package exceeds review budget');
let guardianV2 = false;
const v2Bytes = await readFile(v2File).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
if (v2Bytes) {
  if (v2Bytes.length !== GUARDIAN_V2_BYTES || createHash('sha256').update(v2Bytes).digest('hex') !== GUARDIAN_V2_SHA)
    throw new Error('Guardian v2 asset mismatch');
  if (v2Bytes.subarray(0, 4).toString('ascii') !== 'glTF' || v2Bytes.readUInt32LE(4) !== 2 || v2Bytes.readUInt32LE(8) !== v2Bytes.length)
    throw new Error('Guardian v2 invalid GLB');
  guardianV2 = true;
}

const worldKeys = Object.keys(EXPECTED).filter(key => key !== 'guardian-b255-winged');
const requireLines = Object.fromEntries(Object.entries(EXPECTED).map(([key, [relative]]) => [key,
  `require('../scene-src/assets/build127-private/${relative}')`]));
if (guardianV2) requireLines['guardian-v2-pearl-gold'] = `require('../scene-src/assets/guardian-v2/guardian-v2-pearl-gold.glb')`;
const metadata = Object.fromEntries(Object.entries(EXPECTED).map(([key, [, bytes, sha256]]) => [key, { bytes, sha256 }]));
if (guardianV2) metadata['guardian-v2-pearl-gold'] = { bytes: GUARDIAN_V2_BYTES, sha256: GUARDIAN_V2_SHA };
const source = `// Generated by scripts/stage-build127-private-assets.mjs. Never commit this private file.\n` +
`import { Asset } from 'expo-asset';\nimport { File } from 'expo-file-system';\n` +
`import type { Build127BinaryAsset, Build127SceneAssets, Build127WorldVariant } from './build127-assets.types';\n\n` +
`const MODULES: Record<string, number> = {\n${Object.entries(requireLines).map(([key, value]) => `  ${JSON.stringify(key)}: ${value},`).join('\n')}\n};\n` +
`const META = ${JSON.stringify(metadata)} as const;\n` +
`const SOURCE_IMAGE_SHA = ${JSON.stringify(SOURCE_IMAGE_SHA)};\n` +
`const WORLD_KEYS = new Set(${JSON.stringify(worldKeys)});\n` +
`let guardianPromise: Promise<Build127BinaryAsset> | null = null;\n\n` +
`async function readAsset(key: string, schema: string): Promise<Build127BinaryAsset> {\n` +
`  const moduleId = MODULES[key]; const meta = META[key as keyof typeof META];\n` +
`  if (!moduleId || !meta) throw new Error('build127_asset_not_registered');\n` +
`  const asset = Asset.fromModule(moduleId); await asset.downloadAsync();\n` +
`  const uri = asset.localUri || asset.uri; if (!uri) throw new Error('build127_asset_uri_missing');\n` +
`  const file = new File(uri); const glbBase64 = await file.base64();\n` +
`  if (Math.floor(glbBase64.length * 3 / 4) < meta.bytes - 2) throw new Error('build127_asset_truncated');\n` +
`  return { schema, key, modelSha256: meta.sha256, byteLength: meta.bytes, glbBase64, internalQaOnly: true, productionApproved: false, physicalIphoneCertified: false, build127Review: true };\n` +
`}\n\n` +
`function worldKey(world: string, variant: Build127WorldVariant): string | null {\n` +
`  if (world === 'relationships') return variant === 'singles' ? 'relationships-singles' : 'relationships-realm';\n` +
`  const suffix: Record<string,string> = {home:'residence',work:'command',creativity:'dream',wellbeing:'health',events:'village',style:'closet',staarverse:'universe',staarsonic:'studio',diggitstaar:'workstation'};\n` +
`  return suffix[world] ? world + '-' + suffix[world] : null;\n` +
`}\n\n` +
`async function guardian(): Promise<Build127BinaryAsset> {\n` +
(guardianV2
  ? `  guardianPromise ||= readAsset('guardian-v2-pearl-gold','staar-build127-guardian-review-v1').then(asset => ({...asset, sourceImageSha256: SOURCE_IMAGE_SHA, prefittedFace: true, wingless: true, rigModelSha256: asset.modelSha256}));\n`
  : `  guardianPromise ||= readAsset('guardian-b255-winged','staar-build127-guardian-review-v1').then(asset => ({...asset, sourceImageSha256: SOURCE_IMAGE_SHA, prefittedFace: true, rigModelSha256: asset.modelSha256}));\n`) +
`  const pending = guardianPromise;\n  try { return await pending; } catch (error) {\n    if (guardianPromise === pending) guardianPromise = null;\n    throw error;\n  }\n` +
`}\n\n` +
`export async function loadBuild127SceneAssets(world: string, variant: Build127WorldVariant, readOnly: boolean, skipReviewWorld = false): Promise<Build127SceneAssets | null> {\n` +
`  if (process.env.EXPO_PUBLIC_BUILD127_LOCKED_REVIEW !== '1') return null;\n` +
`  const key = worldKey(world, variant);\n` +
`  const worldAsset = !skipReviewWorld && key && WORLD_KEYS.has(key) ? await readAsset(key,'staar-build127-world-review-v1') : null;\n` +
`  let guardianReadFailed = false;\n` +
`  const guardianAsset = !readOnly && (world === 'hub' || key !== null) ? await guardian().catch(() => { guardianReadFailed = true; return null; }) : null;\n` +
`  return { worldAsset, guardianAsset, guardianReadFailed };\n` +
`}\n`;
await writeFile(output, source, { mode: 0o600 });
console.log(JSON.stringify({ schema: manifest.schema, assets: Object.keys(EXPECTED).length, rawBytes: total, guardian: guardianV2 ? 'guardian-v2-pearl-gold' : 'guardian-b255-winged', output }, null, 2));
