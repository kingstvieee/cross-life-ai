import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, TextInput,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { useAuth } from '@/src/auth';
import { theme, portalMeta } from '@/src/theme';
import { WORLD_BY_ID } from '@/lib/staarwardd/world-directory';
import { GuardianPresence } from '@/components/staarwardd/guardian-presence';
import { VoiceInput } from '@/components/staarwardd/voice-input';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { conversationKey, rememberConversation, type ConversationSessions } from '@/lib/staarwardd/conversation-session';

import { workFocusHandoff } from '@/src/work-focus';

const MAX_CHAT_CHARS = 50000;
const COMPANION_NAMES: Record<string, string> = { guardian: 'Guardian', kaia: 'Kaia', atlas: 'Atlas' };

type Msg = { role: 'user' | 'assistant'; text: string };
// Cache survives chat-screen navigation but never persists to disk.
const conversationCacheByUser = new Map<string, ConversationSessions>();

type GuardianConversationProps = {
  portal?: string;
  draft?: string;
  voiceIntent?: string;
  workFocus?: string;
  onClose: () => void;
  embedded?: boolean;
  world?: string;
  contextLine?: string;
};

export function GuardianConversation({ portal, draft, voiceIntent, workFocus, onClose, embedded = false, world, contextLine }: GuardianConversationProps) {
  const insets = useSafeAreaInsets();
  const { api, user } = useAuth();
  const audio = useStaarAudio();
  const companion = COMPANION_NAMES[user?.companion || 'guardian'];
  const scrollRef = useRef<ScrollView>(null);

  const sessionKey = conversationKey(typeof portal === 'string' ? portal : null);
  const userKey = String(user?.user_id ?? 'signed-out');
  // Keep only the active authenticated user's volatile conversation cache.
  useEffect(() => {
    for (const key of conversationCacheByUser.keys()) {
      if (key !== userKey) conversationCacheByUser.delete(key);
    }
  }, [userKey]);
  const savedSession = conversationCacheByUser.get(userKey)?.[sessionKey];
  const lastSessionIdentity = useRef(`${userKey}:${sessionKey}`);
  const [msgs, setMsgs] = useState<Msg[]>(() => savedSession?.turns ?? []);
  const [input, setInput] = useState(() => typeof draft === 'string' ? draft.slice(0, MAX_CHAT_CHARS) : savedSession?.draft ?? '');
  useEffect(() => { if (typeof draft === 'string') setInput(draft.slice(0, MAX_CHAT_CHARS)); }, [draft]);
  useEffect(() => {
    if (!user?.user_id) return;
    const identity = `${userKey}:${sessionKey}`;
    if (lastSessionIdentity.current !== identity) {
      lastSessionIdentity.current = identity;
      return; // Prevent old portal's turns being written into a new portal.
    }
    const sessions = conversationCacheByUser.get(userKey) ?? {};
    conversationCacheByUser.set(userKey, rememberConversation(sessions, sessionKey, { turns: msgs, draft: input }));
  }, [user?.user_id, userKey, sessionKey, msgs, input]);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const voiceOn = audio.master && audio.voice && !audio.speechQuiet;
  const [historyReady, setHistoryReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const accountingKey = useRef<string | null>(null);
  useEffect(() => { if (audio.voiceNotice) setNotice(audio.voiceNotice); }, [audio.voiceNotice]);
  const pending = useRef(false);
  const requestContext = useRef(`${userKey}:${sessionKey}`);
  useEffect(() => {
    const identity = `${userKey}:${sessionKey}`;
    if (requestContext.current !== identity) {
      requestContext.current = identity;
      requestGeneration.current++;
      requestAbort.current?.abort();
      requestAbort.current = null;
      pendingMessage.current = null;
      accountingKey.current = null;
      pending.current = false;
      setBusy(false);
      setRetryMessage(null);
    }
  }, [userKey, sessionKey]);
  const requestGeneration = useRef(0);
  const requestAbort = useRef<AbortController | null>(null);
  const pendingMessage = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; requestGeneration.current++; requestAbort.current?.abort(); requestAbort.current = null; };
  }, []);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
    setHistoryReady(false); setNotice('');
    const cached = conversationCacheByUser.get(userKey)?.[sessionKey];
    setMsgs(cached?.turns ?? []);
    const focusText = workFocus === 'review' && user && !user.is_demo && portal === 'work'
      ? workFocusHandoff.consume(userKey, portal)
      : null;
    setInput(focusText ? [cached?.draft, focusText].filter(Boolean).join('\n\n').slice(0, MAX_CHAT_CHARS) : cached?.draft ?? '');
    void api('/api/guardian/history' + (portal ? '?portal=' + encodeURIComponent(portal) : ''))
      .then(async r => {
        if (!r.ok) throw new Error('Conversation history could not be loaded.');
        const data = await r.json();
        if (active) {
          const history: Msg[] = data.turns.flatMap((t: { message: string; reply: string }) => [{ role: 'user' as const, text: t.message }, { role: 'assistant' as const, text: t.reply }]);
          setMsgs(current => current.length > history.length ? current : history);
        }
      }).catch(e => { if (active) setNotice(e.message); })
      .finally(() => { if (active) setHistoryReady(true); });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [api, portal, sessionKey, userKey, workFocus, user?.is_demo]);

  const suggestions = portal
    ? [portalMeta[portal]?.tagline || 'What should I focus on?', 'Help me choose a practical next step']
    : ['Help me set up my worlds', 'Plan my next priority', 'What can you help me prepare?'];

  const send = async (text?: string, retry = false) => {
    const message = (text ?? input).trim();
    if (!message || pending.current || !historyReady || listening) return;
    if (message.length > MAX_CHAT_CHARS) { setNotice('Message is too long. Limit: 50,000 characters.'); return; }
    const utcDay = new Date().toISOString().slice(0, 10);
    if (retry && accountingKey.current && !accountingKey.current.startsWith(`${utcDay}:`)) {
      setNotice('This retry expired. Check conversation history before sending the message again.');
      setRetryMessage(null);
      setInput(message);
      return;
    }
    const turnKey = (retry && accountingKey.current) || `${utcDay}:${randomUUID().replace(/-/g, '')}`;
    accountingKey.current = turnKey;
    pending.current = true;
    setRetryMessage(null);
    setNotice('');
    const requestId = ++requestGeneration.current;
    const abort = new AbortController();
    requestAbort.current = abort;
    pendingMessage.current = message;
    setInput('');
    if (!retry) setMsgs((m) => [...m, { role: 'user', text: message }]);
    setBusy(true);
    try {
      const r = await api('/api/guardian/chat-once', {
        method: 'POST',
        signal: abort.signal,
        headers: { 'Idempotency-Key': turnKey },
        body: JSON.stringify({ message, portal: portal || null, companion: user?.companion || 'guardian' }),
      });
      if (requestId !== requestGeneration.current || !mounted.current) return;
      if (r.ok) {
        const data = await r.json();
        if (requestId !== requestGeneration.current || !mounted.current) return;
        setMsgs((m) => [...m, { role: 'assistant', text: data.reply || '…' }]);
        if (voiceOn) void audio.speak(data.reply);
      } else {
        const error = r.status === 409 ? await r.json().catch(() => null) : null;
        if (requestId !== requestGeneration.current || !mounted.current) return;
        if (error?.detail === 'chat_request_already_claimed') {
          setNotice('Guardian already accepted this message. Reopen the conversation to check for a reply.');
          return;
        }
        setRetryMessage(message);
        setNotice(r.status === 413 || r.status === 422 ? 'The server rejected this message size or format. Your text is preserved for editing or retry; shorter sections may work better.' : r.status === 429 ? 'Guardian is receiving too many requests. Your message is preserved; retry after the limit resets.' : 'Guardian could not complete that request. Retry when ready.');
      }
    } catch {
      if (requestId === requestGeneration.current && mounted.current && !abort.signal.aborted) {
        setRetryMessage(message);
        setNotice('Connection dropped. Your message is available to retry.');
      }
    } finally {
      if (requestId === requestGeneration.current && mounted.current) {
        setBusy(false);
        pending.current = false;
        requestAbort.current = null;
        pendingMessage.current = null;
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
      }
    }
  };

  return (
    <SafeAreaView style={[styles.root, embedded && styles.glass]} edges={embedded ? [] : ['top']} testID="chat-root">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={embedded ? "Close Guardian conversation" : "Go back"} style={styles.backBtn} onPress={onClose} testID="back-btn">
          <Ionicons name="chevron-back" size={20} color="#F3F4F6" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.h}>{companion}</Text>
          <Text style={styles.sub}>{world && WORLD_BY_ID[world] ? WORLD_BY_ID[world].name.toUpperCase() : portal ? `${portalMeta[portal]?.name?.toUpperCase()} PORTAL CONTEXT` : 'PRIVATE CONVERSATION'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={voiceOn ? 'Mute companion' : 'Enable spoken replies'} onPress={() => { if (voiceOn) audio.setSpeechQuiet(true); else { audio.update({ master: true, voice: true }); audio.setSpeechQuiet(false); } }}><Ionicons name={voiceOn ? 'volume-high-outline' : 'volume-mute-outline'} size={22} color="#DCE2E9" /></Pressable>
      </View>

      {!embedded && user?.companion === 'guardian' && <GuardianPresence listening={listening} thinking={busy} />}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 16, flexGrow: 1, width: '100%', maxWidth: 680, alignSelf: 'center' }}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {contextLine && <Text accessibilityLiveRegion="polite" style={styles.contextLine}>{contextLine}</Text>}
          {!historyReady && <ActivityIndicator accessibilityLabel="Loading conversation" color="#DDE3EA" />}
          {notice ? <Text accessibilityRole="alert" style={styles.sub}>{notice}</Text> : null}
          {msgs.length === 0 && (
            <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 20 }}>
              <Text style={styles.greeting}>
                {portal
                  ? `You're in ${portalMeta[portal]?.name}. ${portalMeta[portal]?.tagline}`
                  : `I'm ${companion}. We can work with the context you’ve chosen to share.`}
              </Text>
              <View style={{ gap: 8, marginTop: 16 }}>
                {suggestions.map((s, i) => (
                  <Pressable accessibilityRole="button" key={i} style={styles.suggestion} onPress={() => send(s)} testID={`suggestion-${i}`}>
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          {msgs.map((m, i) => (
            <View key={i} style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.aiBubble]}>
              <Text style={[styles.bubbleText, m.role === 'user' && { color: '#FFFFFF' }]}>{m.text}</Text>
            </View>
          ))}
          {retryMessage && !busy && <Pressable accessibilityRole="button" accessibilityLabel="Retry failed Guardian message" onPress={() => { if (retryMessage) void send(retryMessage, true); }} style={styles.suggestion}><Text style={styles.suggestionText}>Retry last message</Text></Pressable>}
          {busy && (
            <View style={[styles.bubble, styles.aiBubble, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
              <ActivityIndicator size="small" color="#DDE3EA" />
              <Text style={[styles.bubbleText, { opacity: 0.6 }]}>{companion} is thinking…</Text>
            </View>
          )}
        </ScrollView>

        {busy && <Pressable accessibilityRole="button" accessibilityLabel="Cancel pending Guardian reply" onPress={() => { const cancelledMessage = pendingMessage.current; requestGeneration.current++; requestAbort.current?.abort(); requestAbort.current = null; pendingMessage.current = null; pending.current = false; setBusy(false); if (cancelledMessage) setRetryMessage(cancelledMessage); setNotice('Reply cancelled. You can retry the message or send another.'); }} style={{ paddingHorizontal: 20, paddingVertical: 8 }}><Text style={{ color: '#F1DFA7' }}>Cancel pending reply</Text></Pressable>}
        {voiceIntent === 'microphone' && <Text accessibilityRole="text" style={{ color: '#F1DFA7', paddingHorizontal: 20, paddingTop: 8, fontSize: 12 }}>Microphone ready. Tap Speak below to begin recording; nothing is recorded automatically.</Text>}
        <VoiceInput onListening={setListening} onTranscript={(text) => { setInput(previous => { const combined = previous.trim() ? `${previous.trimEnd()}\n${text}` : text; return combined.slice(0, MAX_CHAT_CHARS); }); setNotice('Transcript added to your draft. Review before sending; combined text is limited to 50,000 characters.'); }} disabled={busy || !historyReady} />
        <Text accessibilityRole="text" accessibilityLabel={`Message length ${input.length} of ${MAX_CHAT_CHARS} characters`} style={{ color: input.length >= MAX_CHAT_CHARS ? "#F1DFA7" : "#8D98A6", fontSize: 11, textAlign: "right", paddingHorizontal: 22, paddingTop: 5 }}>{input.length.toLocaleString()} / {MAX_CHAT_CHARS.toLocaleString()}</Text>
        <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            maxLength={MAX_CHAT_CHARS}
            placeholder={`Message ${companion}…`}
            placeholderTextColor="rgba(255,255,255,0.35)"
            multiline
            textAlignVertical="top"
            accessibilityHint="Multiline message. Use the send button to submit."
            testID="chat-input"
          />
          <Pressable accessibilityRole="button" style={[styles.sendBtn, (!input.trim() || busy) && { opacity: 0.4 }]} onPress={() => send()} disabled={!input.trim() || busy || listening} accessibilityLabel="Send message" testID="send-btn">
            <Ionicons name="arrow-up" size={20} color="#000000" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A0B0E' },
  glass: { backgroundColor: 'transparent' },
  contextLine: { color: '#F2D9AD', fontSize: 14, lineHeight: 21, marginBottom: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)',
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: '#15171D',
  },
  h: { fontSize: 19, fontWeight: '800', color: '#FFFFFF' },
  sub: { fontSize: 9, letterSpacing: 2, color: '#DDE3EA', fontWeight: '700', marginTop: 2 },
  liveDot: { width: 10, height: 10, borderRadius: 999, backgroundColor: theme.color.energy },
  greeting: { fontSize: 17, fontWeight: '700', color: '#F3F4F6', lineHeight: 25 },
  suggestion: {
    paddingHorizontal: 16, paddingVertical: 13, borderRadius: 999, alignSelf: 'flex-start',
    borderWidth: 1, borderColor: 'rgba(220,226,234,0.3)', backgroundColor: 'rgba(34,38,43,0.8)',
  },
  suggestionText: { fontSize: 13.5, fontWeight: '600', color: '#F3F4F6' },
  bubble: { maxWidth: '84%', padding: 14, borderRadius: 20, marginBottom: 10 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#1F222B', borderBottomRightRadius: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  aiBubble: {
    alignSelf: 'flex-start', backgroundColor: 'rgba(34,38,43,0.8)', borderBottomLeftRadius: 6,
    borderWidth: 1, borderColor: 'rgba(220,226,234,0.25)',
  },
  bubbleText: { fontSize: 14.5, lineHeight: 21, color: '#F3F4F6' },
  inputRow: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10, alignItems: 'center',
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)', backgroundColor: '#0A0B0E',
  },
  input: {
    flex: 1, minHeight: 48, maxHeight: 144, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 18, paddingVertical: 13, fontSize: 14.5, color: '#F3F4F6', backgroundColor: '#15171D',
  },
  sendBtn: { width: 48, height: 48, borderRadius: 999, backgroundColor: '#DDE3EA', alignItems: 'center', justifyContent: 'center' },
});
