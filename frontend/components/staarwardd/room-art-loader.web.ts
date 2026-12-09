import { Asset } from 'expo-asset';
import { roomArtDataUrl } from '@/lib/staarwardd/room-art';

/** Reads a bundled room master as a data URL from this site's own static files. */
export async function loadRoomArt(source: number): Promise<string | null> {
  const uri = Asset.fromModule(source).uri;
  if (!uri || /^https?:\/\//.test(uri) && new URL(uri).origin !== window.location.origin) return null; // same-origin only
  const response = await fetch(uri, { credentials: 'omit' });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return roomArtDataUrl(btoa(binary));
}
