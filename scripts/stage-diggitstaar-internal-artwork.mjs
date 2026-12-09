// Source is supplied from the owner's private artwork handoff, never a repository file or a public URL (main 0a0ca51).
// It is staged into the app only on the signed, explicitly authorized lanes, after its size and checksum are verified.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const module = new URL('../frontend/components/staarwardd/diggitstaar-studio-source.ios.ts', import.meta.url);
const assetDir = new URL('../frontend/generated/private-portal-art/', import.meta.url);
const asset = new URL('diggitstaar-studio.jpeg', assetDir);
const temporaryAsset = new URL('diggitstaar-studio.jpeg.tmp', assetDir);
const moduleText = "export default require('../../generated/private-portal-art/diggitstaar-studio.jpeg') as number;\n";
const expectedSha256 = 'd40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503';
await rm(module, { force: true });
await rm(asset, { force: true });
await rm(temporaryAsset, { force: true });
if (process.env.STAAR_WINGED_SIGNED_INTERNAL_REVIEW !== '1' || process.env.STAAR_PRIVATE_PORTAL_ARTWORK_AUTHORIZED !== '1') {
  throw new Error('Private DIGGITSTAAR artwork requires the explicitly authorized signed internal review lane.');
}
const source = process.argv[2];
if (!source) throw new Error('Provide the owner’s exact studio artwork JPEG.');
const expectedSize = 800886;
async function retrievePrivateMaster() {
  if (process.env.STAAR_PRIVATE_PORTAL_ARTWORK_AUTHORIZED !== '1') {
    throw new Error('Protected artwork retrieval is not authorized.');
  }
  const token = process.env.STAAR_DIGGITSTAAR_DRIVE_ACCESS_TOKEN;
  if (!token) throw new Error('BLOCKED: configure the private Drive access token in the protected Codemagic environment.');
  try {
    const response = await fetch('https://www.googleapis.com/drive/v3/files/1y99Bm9hzpm2_EU-V6U2qMb_d-cAPURoD?alt=media', {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok || !response.body) throw new Error('Private retrieval failed.');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > expectedSize) throw new Error('Artwork exceeds approved size.');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks, size);
  } catch {
    throw new Error('BLOCKED: authenticated private Drive artwork retrieval failed.');
  }
}
const bytes = source === '--private-drive' ? await retrievePrivateMaster() : await readFile(source);
if (bytes.length !== expectedSize) throw new Error('DIGGITSTAAR artwork does not match approved size.');
if (createHash('sha256').update(bytes).digest('hex') !== expectedSha256) {
  throw new Error('DIGGITSTAAR studio artwork does not match the approved master.');
}
await mkdir(assetDir, { recursive: true, mode: 0o700 });
await writeFile(temporaryAsset, bytes, { mode: 0o600, flag: 'wx' });
await rename(temporaryAsset, asset);
await writeFile(module, moduleText, { mode: 0o600, flag: 'wx' });
console.log('Staged exact owner-approved DIGGITSTAAR artwork for the internal iOS candidate.');
