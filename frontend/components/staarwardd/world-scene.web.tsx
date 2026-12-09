import { useEffect, useMemo, useRef, useState } from 'react';
import { worldSceneHtml } from '@/generated/world-runtime';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { guardianWireFrame, type GuardianAudioFrame } from '@/src/guardian-audio-frame';
import { sceneAction, sceneFallbackActions } from '@/src/scene-events';
import { shouldDispatchSceneAction, type SceneDispatch } from '@/src/scene-action-dedup';

export function WorldScene({ world, variant = 'realm', onAction, guardianAudioFrame = null, embedded = false, onSceneReady,
  guardianPresentation = false, reduceGuardianMotion = false, readOnly = false, onGuardianModelReady,
  onGuardianArrival, onGuardianUnavailable, roomArt = null, quietFallback = false, exitRequest = null, onGuardianExitDone }: { roomArt?: string | null; quietFallback?: boolean; exitRequest?: { to: string; nonce: number } | null; onGuardianExitDone?: (to: string) => void; world: string; variant?: 'realm' | 'singles'; onAction: (action: string) => void; guardianAudioFrame?: GuardianAudioFrame | null;
  embedded?: boolean; readOnly?: boolean; onSceneReady?: () => void; guardianPresentation?: boolean; reduceGuardianMotion?: boolean;
  onGuardianModelReady?: (modelSha256: string) => void; onGuardianArrival?: () => void; onGuardianUnavailable?: () => void }) {
  const iframe = useRef<HTMLIFrameElement | null>(null);
  const audio=useStaarAudio();
  const lastDispatch = useRef<SceneDispatch | null>(null);
  const sceneReady = useRef(false);
  const sceneStartedAt = useRef(0);
  const [retryCount, setRetryCount] = useState(0);
  const session = useMemo(() => `${Date.now()}_${Math.random().toString(36).slice(2)}`, [world, variant, retryCount, guardianPresentation, reduceGuardianMotion, readOnly]);
  useEffect(()=>{
    if (readOnly) return;
    audio.setGuardianRigHash(null);
    return ()=>audio.setGuardianRigHash(null);
  },[world,variant,session,audio.setGuardianRigHash,readOnly]);

  const html = useMemo(() => worldSceneHtml(world, variant, session, false, false, guardianPresentation, reduceGuardianMotion, readOnly, roomArt ?? ''), [world, variant, session, guardianPresentation, reduceGuardianMotion, readOnly, roomArt]);
  const [failedScene, setFailedScene] = useState<string | null>(null);
  const pushGuardianFrame=()=>{
    if(readOnly)return;
    const allowed=audio.master&&audio.voice&&!audio.speechQuiet&&audio.voicePlaybackActive;
    iframe.current?.contentWindow?.postMessage(
      guardianWireFrame(allowed?(guardianAudioFrame??audio.guardianAudioFrame):null,session),'*');
  };
  useEffect(()=>{pushGuardianFrame();},[
    guardianAudioFrame,audio.guardianAudioFrame,audio.master,audio.voice,
    audio.speechQuiet,audio.voicePlaybackActive,session,
  ]);

  const sceneKey = `${world}:${variant}`;
  // B266: the app is leaving this room: the Guardian walks into a portal; the scene answers guardian-exit-done
  const exitDone = useRef(onGuardianExitDone); exitDone.current = onGuardianExitDone;
  useEffect(() => {
    if (!exitRequest) return;
    if (readOnly || !sceneReady.current) { exitDone.current?.(exitRequest.to); return; }
    iframe.current?.contentWindow?.postMessage({ source: 'staar-guardian-travel-v1', session, type: 'exit', to: exitRequest.to }, '*');
  }, [exitRequest?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const failed = failedScene === sceneKey;
  useEffect(() => {
    if (world === 'hub' && !readOnly && failed) onGuardianUnavailable?.();
  }, [world, readOnly, failed, onGuardianUnavailable]);
  useEffect(() => {
    sceneReady.current = false;
    sceneStartedAt.current = 0;
    // Count only foreground time; a hidden tab cannot deliver animation frames.
    let foregroundMs = 0;
    let lastTick = performance.now();
    const watchdog = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) foregroundMs += Math.min(now - lastTick, 1000);
      lastTick = now;
      if (!sceneReady.current && foregroundMs >= (sceneStartedAt.current ? 30000 : 15000)) setFailedScene(sceneKey);
    }, 500);
    return () => clearInterval(watchdog);
  }, [sceneKey, session]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow) return;
      if (event.data?.session !== session) return;
      if (event.data?.source === 'staar-scene-v1' && event.data.type === 'unavailable' && event.data.world === world) {
        setFailedScene(sceneKey);
        return;
      }
      if (event.data?.source === 'staar-scene-v1' && event.data.type === 'ready' && event.data.world === world) {
        sceneReady.current = true;
        onSceneReady?.();
        return;
      }
      if (readOnly) return;
      if (event.data?.source === 'staar-scene-v1' && event.data.type === 'guardian-exit-done') { onGuardianExitDone?.(typeof event.data.to === 'string' ? event.data.to : ''); return; }
      if(event.data?.source === 'staar-scene-v1'&&event.data.type === 'guardian-face-ready'&&
        event.data.world===world&&typeof event.data.modelSha256==='string'){
        audio.setGuardianRigHash(event.data.modelSha256);
        onGuardianModelReady?.(event.data.modelSha256);
        return;
      }
      if (world === 'hub' && event.data?.source === 'staar-scene-v1' && event.data.world === world) {
        if (event.data.type === 'guardian-arrived') { onGuardianArrival?.(); return; }
        if (event.data.type === 'guardian-unavailable') { onGuardianUnavailable?.(); return; }
      }
        if (world === 'work' && event.data?.source === 'staar-scene-v1' && event.data.world === world) {
        if (event.data.type === 'guardian-arrived') { onGuardianArrival?.(); return; }
        if (event.data.type === 'guardian-unavailable') { onGuardianUnavailable?.(); return; }
      }
      const action = sceneAction(event.data, world);
      if (action) { const next = { world, action, atMs: Date.now() }; if (shouldDispatchSceneAction(lastDispatch.current, next)) { lastDispatch.current = next; onAction(action); } }
    };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [onAction, world, sceneKey, session, audio.setGuardianRigHash, guardianPresentation,
    onSceneReady, onGuardianModelReady, onGuardianArrival, onGuardianUnavailable, onGuardianExitDone, readOnly]);
  if (failed && (guardianPresentation || quietFallback)) return null; // the room screen keeps its approved picture underneath
  if (failed) return <div role="region" aria-label="Safe world navigation"
    style={{ padding: 22, background: '#030713', color: '#D6DFEC', minHeight: 420 }}>
    <p role="alert" style={{ color: '#F2DFB4', fontWeight: 700 }}>3D preview unavailable</p>
    <p>{readOnly ? 'The local guest scene could not load. Your portal artwork is still available above.' : 'The local scene could not render. Use safe navigation below. No devices or external services were activated.'}</p>
    <button type="button" onClick={() => { setRetryCount(count => count + 1); setFailedScene(null); }}
      style={{ minHeight: 48, padding: 14, marginBottom: 12, borderRadius: 12, border: '1px solid #D5C08B', background: '#17202B', color: '#F2DFB4' }}>Retry 3D preview</button>
    <nav aria-label="World controls" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      {(readOnly ? [] : sceneFallbackActions(world)).map(([label, action]) => <button key={action} type="button"
        onClick={() => onAction(action)}
        style={{ minHeight: 48, padding: 14, borderRadius: 12, border: '1px solid #9AAABF', background: '#17202B', color: '#F2F5FA' }}>
        {label}
      </button>)}
    </nav>
  </div>;
  return <iframe key={`${sceneKey}:${retryCount}`} ref={iframe} onLoad={() => { sceneStartedAt.current = performance.now(); pushGuardianFrame(); }} title={guardianPresentation ? 'Guardian' : `${world} navigable 3D environment`} srcDoc={html}
    onError={() => setFailedScene(sceneKey)}
    sandbox="allow-scripts" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', minHeight: embedded ? 0 : 420, border: 0, display: 'block', background: guardianPresentation ? 'transparent' : '#030713' }} />;
}
