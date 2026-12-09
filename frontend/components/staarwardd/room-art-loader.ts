import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { roomArtDataUrl } from '@/lib/staarwardd/room-art';

/** Reads a bundled room master as a data URL. Local file only: nothing is fetched from the network. */
export async function loadRoomArt(source: number): Promise<string | null> {
  const asset = Asset.fromModule(source);
  if (!asset.localUri) await asset.downloadAsync(); // for a bundled asset this resolves the on-device file
  if (!asset.localUri) return null;
  return roomArtDataUrl(await new File(asset.localUri).base64());
}
