import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
// B279: tools open as glass over the room they belong to.
import { InRoomPanel as SafeAreaView } from '@/components/staarwardd/in-room-panel';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { roomToolkit } from '@/lib/staarwardd/room-tools';
import { ROOM_CONTROL_REGISTRY } from '@/lib/staarwardd/room-controls';
import { GuardianToolBar } from '@/components/staarwardd/guardian-tool-bar';
import { RoomToolPanel } from '@/components/staarwardd/room-tool-panel';

/** /room-tools?world=style: the tools of one room, one area at a time. Signed-in accounts only. */
export default function RoomTools() {
  const { world: raw, tool: wanted, preset: rawPreset, control: controlId } = useLocalSearchParams<{ world?: string; tool?: string; preset?: string; control?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const kit = roomToolkit(raw);
  const [toolId, setToolId] = useState<string | null>(typeof wanted === 'string' ? wanted : null);
  const [usedPreset, setUsedPreset] = useState(true);
  const control = typeof controlId === 'string' ? ROOM_CONTROL_REGISTRY[controlId] : undefined;
  const preset = (() => { try { return typeof rawPreset === 'string' ? JSON.parse(rawPreset) as Record<string, unknown> : undefined; } catch { return undefined; } })();
  if (!kit) return <Redirect href={'/hub' as never} />;
  const signedIn = Boolean(user && !user.is_demo);
  const current = kit.tools.find(t => t.id === toolId) ?? kit.tools[0];
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 850, width: '100%', alignSelf: 'center', paddingBottom: 120 }}>
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/environment', params: { world: String(raw) } } as never)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>Back</Text>
      </Pressable>
      <Text testID="room-tool-title" accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 28, fontWeight: '700' }}>{kit.name}</Text>
      {loading ? null : !signedIn ? <Text style={{ color: '#C5CEDB', lineHeight: 22 }}>Sign in with your own account to use these tools.</Text> : <>
        {control?.status === 'provider_required' ? <Text testID="room-control-needs" style={{ color: '#F1DDAF', lineHeight: 22, borderWidth: 1, borderColor: '#74664C', borderRadius: 12, padding: 12 }}>
          {control.label}: not connected yet. {control.needs}</Text> : null}
        <GuardianToolBar world={String(raw)} onPick={id => { setToolId(id); setUsedPreset(false); }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {kit.tools.map(t => <Pressable key={t.id} testID={'room-tool-' + t.id} accessibilityRole="button" onPress={() => { setToolId(t.id); setUsedPreset(false); }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: t.id === current.id ? '#F1DDAF' : '#3A4558' }}>
            <Text style={{ color: t.id === current.id ? '#F1DDAF' : '#C5CEDB', fontWeight: '700' }}>{t.name}</Text></Pressable>)}
        </View>
        <RoomToolPanel key={String(raw) + current.id} world={String(raw)} tool={current} preset={usedPreset && current.id === wanted ? preset : undefined} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}
