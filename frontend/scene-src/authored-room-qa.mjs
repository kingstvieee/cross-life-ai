import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

export function permitsAuthoredRoomArchive(env) {
  return env.EAS_BUILD_PROFILE === 'production' &&
    env.STAAR_INTERNAL_TESTFLIGHT_GUARDIAN === '1' &&
    env.STAAR_INTERNAL_HOME_REVIEW === '1' &&
    env.STAAR_PRIVATE_AUTHORED_ROOM_QA_ALLOWED === '1' &&
    env.STAAR_PRIVATE_AUTHORED_ROOM_QA === '1' &&
    env.STAAR_PRIVATE_DEVICE_QA_BUILD !== '1';
}

export async function loadAuthoredRoomArchive(root, env = process.env) {
  if (env.STAAR_PRIVATE_AUTHORED_ROOM_QA !== '1') return null;
  if (!permitsAuthoredRoomArchive(env)) throw Error('Authored rooms are only allowed in the private signed archive workflow');
  const manifest = JSON.parse(await readFile(path.join(root,'authored-room-qa-manifest.json'),'utf8'));
  const entries = Object.entries(manifest);
  const folder = env.STAAR_AUTHORED_ROOM_DIRECTORY;
  if (!folder || !path.isAbsolute(folder) || entries.length !== 11) throw Error('Missing protected authored room directory or manifest');
  const canonical = await realpath(folder);
  const names = (await readdir(canonical)).filter(n=>n.endsWith('.glb')).sort();
  if (names.join('|')!==entries.map(([name])=>name+'.glb').sort().join('|')) throw Error('Wrong protected authored room set');
  const rooms={};
  for (const [key,[size,sha]] of entries){
    if (!/^[a-z]+-[a-z]+$/.test(key) || !Number.isInteger(size) || size < 100 || size > 4*1024*1024 || !/^[a-f0-9]{64}$/.test(sha)) throw Error('Invalid pinned room manifest');
    const source=path.join(canonical,key+'.glb');
    const file=await lstat(source);
    if (!file.isFile()||file.isSymbolicLink()||file.size!==size) throw Error('Unexpected protected room file: '+key);
    const bytes=await readFile(source);
    if (bytes.length!==size || bytes.toString('ascii',0,4)!=='glTF' || bytes.readUInt32LE(8)!==size ||
        createHash('sha256').update(bytes).digest('hex')!==sha) throw Error('Authored room hash mismatch: '+key);
    rooms[key]={modelSha256:sha,glbBase64:bytes.toString('base64'),internalQaOnly:true,productionApproved:false};
  }
  return rooms;
}
