import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/src/auth';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { VoiceInput } from './voice-input';

export function InRoomGuardian({ portal, initialDraft, onClose, onListening }: {
  portal: string | null; initialDraft: string; onClose: () => void; onListening?: (active: boolean) => void;
}) {
  const { api, user } = useAuth();
  const audio = useStaarAudio();
  const [draft, setDraft] = useState(initialDraft);
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const currentAudio = useRef(audio);
  currentAudio.current = audio;
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        request.current?.abort();
        request.current = null;
        currentAudio.current.stopSpeech();
        setBusy(false);
      }
    });
    return () => {
      mounted.current = false;
      request.current?.abort();
      request.current = null;
      currentAudio.current.stopSpeech();
      sub.remove();
    };
  }, []);
  useEffect(() => { setDraft(initialDraft); }, [initialDraft]);
  useEffect(() => { onListening?.(listening || busy); return () => onListening?.(false); }, [listening, busy, onListening]);
  async function send() {
    const message = draft.trim();
    if (!user || user.is_demo || user.cross_life_paused || !message || request.current || listening || AppState.currentState !== 'active') return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setNotice('');
    try {
      const response = await api('/api/guardian/chat-once', {
        method: 'POST', signal: controller.signal,
        body: JSON.stringify({ message, portal, companion: 'guardian' }),
      });
      if (!response.ok) throw new Error('Guardian could not complete this request. Your draft is preserved.');
      const data = await response.json();
      if (!mounted.current || controller.signal.aborted || request.current !== controller || AppState.currentState !== 'active') return;
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('Guardian returned no reply.');
      setReply(data.reply); setDraft('');
      const spoken = await currentAudio.current.speak(data.reply, undefined, 'guardian-synchronized');
      if (mounted.current && request.current === controller && !spoken) setNotice('Spoken reply unavailable or muted. Read the response above.');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) setNotice(error instanceof Error ? error.message : 'Connection unavailable. Your draft is preserved.');
    } finally {
      if (mounted.current && request.current === controller) { request.current = null; setBusy(false); }
    }
  }
  return <View style={{ padding: 12, gap: 6, backgroundColor: '#101722', borderTopWidth: 1, borderColor: '#74664C' }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>ATLAS</Text>
      <Pressable accessibilityRole="button" onPress={onClose}><Text style={{ color: '#E5EBF5' }}>Close conversation</Text></Pressable>
    </View>
    {!!reply && <Text accessibilityLiveRegion="polite" style={{ color: '#E5EBF5' }} numberOfLines={6}>{reply}</Text>}
    {!!notice && <Text accessibilityRole="alert" style={{ color: '#F1DDAF' }}>{notice}</Text>}
    <VoiceInput onTranscript={text => setDraft(previous => [previous.trim(), text].filter(Boolean).join(' ').slice(0, 50000))} disabled={busy || !!user?.cross_life_paused} onListening={setListening} />
    <TextInput accessibilityLabel="Message ATLAS" value={draft} onChangeText={setDraft} maxLength={50000} multiline style={{ color: '#FFFFFF', minHeight: 44, maxHeight: 96, borderWidth: 1, borderColor: '#74664C', padding: 8 }} />
    <Pressable accessibilityRole="button" disabled={busy || listening || !draft.trim() || !!user?.cross_life_paused} onPress={() => void send()}><Text style={{ color: '#F1DDAF', paddingVertical: 8 }}>{busy ? 'ATLAS is responding' : 'Send to ATLAS'}</Text></Pressable>
  </View>;
}
