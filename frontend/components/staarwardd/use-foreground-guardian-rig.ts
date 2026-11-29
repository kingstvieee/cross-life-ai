import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';

// A blurred mounted WebView may become ready, but cannot change shared audio.
export function useForegroundGuardianRig(session: string, enabled: boolean) {
  const { guardianRigOwner } = useStaarAudio();
  const ready = useRef<{ session: string; sha: string } | null>(null);
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    const release = guardianRigOwner.acquire(session);
    if (ready.current?.session === session) guardianRigOwner.register(session, ready.current.sha);
    return release;
  }, [enabled, guardianRigOwner, session]));
  return useCallback((sha: string) => {
    if (!enabled || !/^[a-f0-9]{64}$/.test(sha)) return;
    ready.current = { session, sha };
    guardianRigOwner.register(session, sha);
  }, [enabled, guardianRigOwner, session]);
}
