import { bindCheckinAccount } from './checkins';
import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { backendUrl, sameOriginApi, identityBackend } from './backend-config';
import { beginWebLogin, finishWebLogin } from './web-session';
import { AppState } from 'react-native';
import { shareWithWatch } from './watch';
import { nativeLogin } from './native-login';

const KEY = 'staar_session_token';

type User = {
  user_id: string;
  email: string;
  name?: string | null;
  picture?: string | null;
  onboarding_complete: boolean;
  autonomy: 'suggest' | 'assist' | 'proactive';
  companion: 'guardian' | 'kaia' | 'atlas';
  portals_enabled: string[];
  portal_privacy: Record<string, { access: boolean; share: boolean; confirm: boolean }>;
  cross_life_paused: boolean;
  is_demo?: boolean;
};

type Ctx = {
  user: User | null;
  token: string | null;
  loading: boolean;
  signIn: (provider: string) => Promise<boolean>;
  loginDemo: () => Promise<User | null>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  patchProfile: (patch: Partial<User>) => Promise<void>;
  exchangeSessionId: (sessionId: string) => Promise<User | null>;
  api: (path: string, init?: RequestInit) => Promise<Response>;
};

const AuthCtx = createContext<Ctx | null>(null);

async function storeToken(t: string | null) {
  if (Platform.OS === 'web') {
    if (t) window.localStorage.setItem(KEY, t); else window.localStorage.removeItem(KEY);
  } else {
    if (t) await SecureStore.setItemAsync(KEY, t); else await SecureStore.deleteItemAsync(KEY);
  }
}

async function readToken(): Promise<string | null> {
  if (Platform.OS === 'web' && sameOriginApi) { window.localStorage.removeItem(KEY); return null; }
  if (Platform.OS === 'web') return window.localStorage.getItem(KEY);
  return await SecureStore.getItemAsync(KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Every account change starts with sharing disabled. No token crosses WCSession.
    void shareWithWatch(false, user?.companion || 'atlas').catch(() => {});
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') void shareWithWatch(false, user?.companion || 'atlas').catch(() => {});
    });
    return () => { sub.remove(); void shareWithWatch(false, 'atlas').catch(() => {}); };
  }, [user?.user_id, user?.companion]);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!token && !user) return new Response(JSON.stringify({ detail: 'sign_in_required' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    // A FormData body sets its own multipart boundary; never label it JSON.
    if (init.body && !(typeof FormData !== 'undefined' && init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return fetch(backendUrl(path), { ...init, headers, credentials: 'include' });
  }, [token, user]);

  const refresh = useCallback(async () => {
    try {
      if (Platform.OS === 'web' && sameOriginApi) {
        const signedIn = await finishWebLogin();
        if (signedIn) { setUser(signedIn); setToken(null); setLoading(false); return; }
      }
      const t = await readToken();
      // A first-time guest has no account session. Do not hold the entire Hub
      // behind a cold-start network call just to discover a missing token.
      if (!t && !(Platform.OS === 'web' && sameOriginApi)) {
        setUser(null); setToken(null); setLoading(false); return;
      }
      const headers = new Headers();
      if (t) headers.set('Authorization', `Bearer ${t}`);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      let r: Response;
      try {
        r = await fetch(backendUrl('/api/auth/me'), {
          headers, credentials: 'include', signal: controller.signal,
        });
      } finally { clearTimeout(timeout); }
      if (r.ok) {
        const account = await r.json();
        if (!account.is_demo && !String(account.user_id).startsWith('demo_')) {
          setUser(account); setToken(t); setLoading(false); return;
        }
      }
      await storeToken(null);
    } catch { /* A missing backend or offline session never creates a guest account. */ }
    setUser(null); setToken(null); setLoading(false);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!loading) void bindCheckinAccount(user && !user.is_demo && !user.cross_life_paused ? user.user_id : '').catch(() => { /* No private data is stored in notifications. */ });
  }, [loading, user?.user_id, user?.is_demo, user?.cross_life_paused]);

  // Compatibility only: guests never acquire an account or a server token.
  const loginDemo = useCallback(async () => null, []);

  const signIn = useCallback(async (provider: string) => {
    if (Platform.OS === 'web' && sameOriginApi) { await beginWebLogin(provider, identityBackend()); return false; }
    if (Platform.OS === 'web') {
      window.location.assign(backendUrl('/api/auth/start/' + encodeURIComponent(provider)));
      return false;
    }
    const data = await nativeLogin(provider);
    if (!data) return false;
    await storeToken(data.session_token);
    setToken(data.session_token);
    setUser(data.user);
    return true;
  }, []);

  const exchangeSessionId = useCallback(async (sessionId: string) => {
    const r = await fetch(backendUrl('/api/auth/session'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    });
    if (!r.ok) return null;
    const data = await r.json();
    await storeToken(data.session_token);
    setToken(data.session_token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await bindCheckinAccount('');
    try {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      await fetch(backendUrl('/api/auth/logout'), { method: 'POST', headers, credentials: 'include' });
    } catch { /* Local access is cleared even when the server is unavailable. */ }
    if (Platform.OS === 'web' && user) { try { sessionStorage.removeItem(`staar-arrival:${user.user_id}`); } catch {} }
    await storeToken(null);
    setToken(null); setUser(null);
  }, [token, user]);

  const patchProfile = useCallback(async (patch: Partial<User>) => {
    if (!user) throw new Error('Sign in before changing your profile.');
    const r = await api('/api/user/profile', { method: 'POST', body: JSON.stringify(patch) });
    if (!r.ok) throw new Error('Your preferences could not be saved. Please try again.');
    setUser(await r.json());
  }, [api, user]);

  const value = useMemo(() => ({ user, token, loading, signIn, loginDemo, logout, refresh, patchProfile, exchangeSessionId, api }),
    [user, token, loading, signIn, loginDemo, logout, refresh, patchProfile, exchangeSessionId, api]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
