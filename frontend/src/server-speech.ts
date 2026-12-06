import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { backendUrl } from './backend-config';
import { transitionGuardianPlayback } from './guardian-playback-state';
import { parseGuardianSpeechClip, type GuardianSpeechClip } from './guardian-speech-clip';
import {guardianFrameFromPlayback, type GuardianAlignedClip, type GuardianAudioFrame} from './guardian-audio-frame';

export type SpeechState = 'idle' | 'loading' | 'speaking' | 'failed';
let state: SpeechState = 'idle';
const listeners = new Set<(value: SpeechState) => void>();
function publish(value: SpeechState) { state = value; listeners.forEach(fn => fn(value)); }
export function observeSpeech(fn: (value: SpeechState) => void) { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; }
let generation = 0;
let requestController: AbortController | null = null;
let player: AudioPlayer | null = null;
let cleanup: (() => void) | null = null;
let cancelled: (() => void) | null = null;
export function stopServerSpeech() {
  generation++; requestController?.abort(); requestController = null;
  cleanup?.(); cleanup = null;
  try { player?.pause(); player?.remove(); } catch { /* already disposed */ }
  player = null; cancelled?.(); cancelled = null; publish('idle');
}
export async function playServerSpeech(fetchLine: (signal: AbortSignal) => Promise<Response>, options: { volume?: number; requireAlignment?: boolean; onStart?: () => void; onPlaybackChange?: (playing: boolean) => void; onClipReady?: (clip: GuardianSpeechClip) => void; resolveAlignment?: (clip: GuardianSpeechClip, signal: AbortSignal) => Promise<GuardianAlignedClip | null>; onAlignedFrame?: (frame: GuardianAudioFrame | null) => void; onDone?: () => void } = {}) {
  stopServerSpeech();
  const current = generation;
  publish('loading');
  try {
    const controller = new AbortController(); requestController = controller;
    const timeout = setTimeout(() => controller.abort(), 45000);
    let response: Response;
    try { response = await fetchLine(controller.signal); } finally { clearTimeout(timeout); }
    if (current !== generation) return;
    if (!response.ok) throw new Error('Natural voice is unavailable. Text conversation remains available.');
    const line = await response.json();
    if (current !== generation) return;
    const clip = parseGuardianSpeechClip(line);
    if (current !== generation) return;
    options.onClipReady?.(clip);
    // Alignment is privately retrieved only when a production-approved 3D
    // Guardian is actually mounted. Failure keeps audio working and face neutral.
    let bound: GuardianAlignedClip | null = null;
    // Start authenticated playback without waiting for the offline mouth
    // aligner to finish. While it runs, the avatar remains neutral. Only a
    // current, unrevoked clip may attach a late alignment to live playback.
    try {
      const pending = options.resolveAlignment?.(clip, controller.signal);
      if(options.requireAlignment){
        if(!pending)throw new Error('Guardian alignment required');
        let timer:ReturnType<typeof setTimeout>|undefined;
        try {
          bound=await Promise.race([pending,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Guardian alignment timed out')),30000);})]);
        } finally {if(timer)clearTimeout(timer);}
        if(!bound)throw new Error('Guardian alignment unavailable');
      } else if(pending)void Promise.resolve(pending).then(result=>{
        if(current===generation && !controller.signal.aborted) bound=result ?? null;
      }).catch(()=>{if(current===generation)bound=null;});
    } catch(error) { if(options.requireAlignment)throw error; bound = null; }
    if (current !== generation) return;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false });
    if (current !== generation) return;
    const active = createAudioPlayer({ uri: backendUrl(clip.url) }, { updateInterval: 100 });
    player = active; active.volume = options.volume ?? 0.8;
    await new Promise<void>((resolve, reject) => {
      cancelled = resolve;
      let playback = { started: false, playing: false };
      const loadingTimer = setTimeout(() => { if (!playback.started) reject(new Error('Voice playback did not start.')); }, 20000);
      const maximumTimer = setTimeout(() => reject(new Error('Voice playback timed out.')), 240000);
      const subscription = active.addListener('playbackStatusUpdate', status => {
        if (current !== generation) return;
        // Expo AudioStatus.currentTime/duration are SECONDS, measured from
        // the actual player rather than invented word timing.
        options.onAlignedFrame?.(guardianFrameFromPlayback(clip,bound,status));
        const transition = transitionGuardianPlayback(playback, status);
        playback = transition.state;
        if (transition.startedNow) { clearTimeout(loadingTimer); options.onStart?.(); }
        if (transition.changed) {
          publish(playback.playing ? 'speaking' : 'loading');
          options.onPlaybackChange?.(playback.playing);
        }
        if (status.error) { reject(new Error('Voice playback failed.')); return; }
        if (status.didJustFinish) { options.onDone?.(); resolve(); return; }
      });
      cleanup = () => { clearTimeout(loadingTimer); clearTimeout(maximumTimer); subscription.remove(); options.onAlignedFrame?.(null); };
      active.play();
    });
    if (current === generation) stopServerSpeech();
  } catch (e) {
    if (current !== generation) return;
    stopServerSpeech(); publish('failed'); throw e;
  }
}
