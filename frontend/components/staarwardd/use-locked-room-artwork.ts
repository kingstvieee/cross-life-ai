import { useEffect, useState } from 'react';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { MAX_ROOM_ARTWORK_B64 } from '@/src/room-artwork-bridge';

type Payload = { mime: 'image/jpeg' | 'image/png'; base64: string };
type Result = { key: string; payload?: Payload; failed?: boolean };

export function useLockedRoomArtwork(key: string, source: number, enabled: boolean) {
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      const asset = Asset.fromModule(source);
      const type = asset.type.toLowerCase();
      const mime = type === 'jpeg' || type === 'jpg' ? 'image/jpeg' : type === 'png' ? 'image/png' : null;
      if (!mime) throw Error('Unrecognized artwork type');
      const fileAsset = await asset.downloadAsync();
      const uri = fileAsset.localUri;
      if (!uri?.startsWith('file://')) throw Error('Bundled artwork file is unavailable');
      const file = new File(uri);
      if (!file.exists || !file.size || file.size > MAX_ROOM_ARTWORK_B64 * .75 - 3) throw Error('Artwork filesize');
      const base64 = await file.base64();
      if (active) setResult({ key, payload: { mime, base64 } });
    })().catch(() => { if (active) setResult({ key, failed: true }); });
    return () => { active = false; };
  }, [key, source, enabled]);
  return enabled && result?.key === key ? result : null;
}
