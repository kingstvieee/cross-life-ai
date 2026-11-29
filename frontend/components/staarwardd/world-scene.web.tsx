import { useForegroundGuardianRig } from './use-foreground-guardian-rig';
import { useEffect, useMemo, useRef, useState } from 'react';
import { worldSceneHtml } from '@/generated/world-runtime';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { guardianWireFrame, type GuardianAudioFrame } from '@/src/guardian-audio-frame';
import { sceneAction, sceneFallbackActions } from '@/src/scene-events';
import { shouldDispatchSceneAction, type SceneDispatch } from '@/src/scene-action-dedup';

export function WorldScene({ world, variant = 'realm', onAction, guardianAudioFrame = null, embedded = false, onSceneReady,
  guardianPresentation = false, reduceGuardianMotion = false, readOnly = false, onGuardianModelReady,
  onGuardianArrival, onGuardianUnavailable, approvedRoomOnly = false, onSceneUnavailable }: { world: string; variant?: 'realm' | 'singles'; onAction: (action: string) => void; guardianAudioFrame?: GuardianAudioFrame | null;
  embedded?: boolean; readOnly?: boolean; onSceneReady?: () => void; guardianPresentation?: boolean; reduceGuardianMotion?: boolean;
  onGuardianModelReady?: (modelSha256: string) => void; onGuardianArrival?: () => void; onGuardianUnavailable?: () => void; approvedRoomOnly?: boolean; onSceneUnavailable?: () => void }) {
  const iframe = useRef<HTMLIFrameElement | null>(null);
  const audio=useStaarAudio();
  const lastDispatch = useRef<SceneDispatch | null>(null);
  const sceneReady = useRef(false);
  const [retryCount, setRetryCount] = useState(0);
  const session = useMemo(() => `${Date.now()}_${Math.random().toString(36).slice(2)}`, [world, variant, retryCount, guardianPresentation, reduceGuardianMotion, readOnly, approvedRoomOnly]);
  const registerGuardianRig = useForegroundGuardianRig(session, !readOnly && (world === 'hub' || approvedRoomOnly));

  const html = useMemo(() => worldSceneHtml(world, variant, session, false, false, guardianPresentation, reduceGuardianMotion, readOnly, approvedRoomOnly), [world, variant, session, guardianPresentation, reduceGuardianMotion, readOnly, approvedRoomOnly]);
  const [failedScene, setFailedScene] = useState<string | null>(null);
  const pushGuardianFrame=()=>{
    if(readOnly)return;
    const allowed=audio.guardianRigOwner.owns(session)&&audio.master&&audio.voice&&!audio.speechQuiet&&audio.voicePlaybackActive;
    iframe.current?.contentWindow?.postMessage(
      guardianWireFrame(allowed?(guardianAudioFrame??audio.guardianAudioFrame):null,session),'*');
  };
  useEffect(()=>{pushGuardianFrame();},[
    guardianAudioFrame,audio.guardianAudioFrame,audio.master,audio.voice,
    audio.speechQuiet,audio.voicePlaybackActive,session,
  ]);

  const sceneKey = `${world}:${variant}`;
  const failed = failedScene === sceneKey;
  useEffect(() => {
    if (world === 'hub' && !readOnly && failed) onGuardianUnavailable?.();
  }, [world, readOnly, failed, onGuardianUnavailable]);
  useEffect(() => {
    sceneReady.current = false;
    const watchdog = setTimeout(() => { if (!sceneReady.current) setFailedScene(sceneKey); }, 15000);
    return () => clearTimeout(watchdog);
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
      if(event.data?.source === 'staar-scene-v1'&&event.data.type === 'guardian-face-ready'&&
        (world==='hub'||approvedRoomOnly)&&event.data.world===world&&typeof event.data.modelSha256==='string'){
        registerGuardianRig(event.data.modelSha256);
        onGuardianModelReady?.(event.data.modelSha256);
        return;
      }
      if (world === 'hub' && event.data?.source === 'staar-scene-v1' && event.data.world === world) {
        if (event.data.type === 'guardian-arrived') { onGuardianArrival?.(); return; }
        if (event.data.type === 'guardian-unavailable') { onGuardianUnavailable?.(); return; }
      }
      const action = sceneAction(event.data, world);
      if (action) { const next = { world, action, atMs: Date.now() }; if (shouldDispatchSceneAction(lastDispatch.current, next)) { lastDispatch.current = next; onAction(action); } }
    };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [onAction, world, sceneKey, session, registerGuardianRig, approvedRoomOnly, guardianPresentation,
    onSceneReady, onGuardianModelReady, onGuardianArrival, onGuardianUnavailable, readOnly]);
  useEffect(() => { if (failed && approvedRoomOnly) onSceneUnavailable?.(); }, [failed, approvedRoomOnly, onSceneUnavailable]);
  if (failed && (guardianPresentation || approvedRoomOnly)) return null;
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
  return <iframe key={`${sceneKey}:${retryCount}`} ref={iframe} onLoad={pushGuardianFrame} title={guardianPresentation ? 'Guardian' : `${world} navigable 3D environment`} srcDoc={html}
    onError={() => setFailedScene(sceneKey)}
    sandbox="allow-scripts" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', minHeight: embedded ? 0 : 420, border: 0, display: 'block', background: guardianPresentation ? 'transparent' : '#030713' }} />;
}
