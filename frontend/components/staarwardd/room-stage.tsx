import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { WorldScene } from '@/components/staarwardd/world-scene';
import { loadRoomArt } from '@/components/staarwardd/room-art-loader';

/**
 * B261: the room itself. A picture room fills its space (the scene's lens keeps the whole picture in view on any
 * screen); the approved picture sits underneath where the scene will draw it, and stays if 3D is unavailable.
 * Other rooms show their picture at its own 16:9 shape.
 */
export function RoomStage({ world, variant, hero, label, onAction, readOnly, exact, exitRequest = null, onGuardianExitDone }: {
  world: string; variant: 'realm' | 'singles'; hero: number; label: string; onAction: (action: string) => void; readOnly: boolean; exact: boolean;
  exitRequest?: { to: string; nonce: number } | null; onGuardianExitDone?: (to: string) => void;
}) {
  const [art, setArt] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    setArt(null); setReady(false);
    if (exact) loadRoomArt(hero).then(value => { if (live) setArt(value); }).catch(() => { if (live) setArt(null); });
    return () => { live = false; };
  }, [exact, hero]);
  return <View testID="room-stage" style={exact ? styles.full : styles.frame}>
    <Image accessibilityLabel={label} source={hero} contentFit="contain" contentPosition="top" style={StyleSheet.absoluteFill} />
    {art !== null && <View testID="room-stage-3d" style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]} pointerEvents={ready ? 'auto' : 'none'}>
      <WorldScene world={world} variant={variant} onAction={onAction} embedded quietFallback readOnly={readOnly} roomArt={art} onSceneReady={() => setReady(true)} exitRequest={exitRequest} onGuardianExitDone={onGuardianExitDone} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#030713', overflow: 'hidden', borderRadius: 12 },
  full: { flex: 1, backgroundColor: '#030713', overflow: 'hidden' },
});
