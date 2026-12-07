import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import { useAuth } from '@/src/auth';

type GuardianRequest = { world?: string; portal?: string; draft?: string; contextLine?: string; voiceIntent?: 'microphone' };
type GuardianContext = { active: GuardianRequest | null; show: (request: GuardianRequest) => void; close: () => void };
const Context = createContext<GuardianContext | null>(null);

export function GuardianContextProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const route = useGlobalSearchParams<{ world?: string; variant?: string }>();
  const pathname = usePathname();
  const identity = JSON.stringify([user?.user_id, pathname, route.world, route.variant]);
  const [session, setSession] = useState<{ identity: string; request: GuardianRequest } | null>(null);
  useEffect(() => { setSession(null); }, [identity]);
  const value = useMemo<GuardianContext>(() => ({
    active: session?.identity === identity ? session.request : null,
    show: request => setSession({ identity, request }),
    close: () => setSession(null),
  }), [identity, session]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useGuardianContext() {
  const context = useContext(Context);
  if (!context) throw new Error('Guardian context provider missing');
  return context;
}
