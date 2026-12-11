import { Pressable, ScrollView, Text } from 'react-native';
// B279: tools open as glass over the room they belong to.
import { InRoomPanel as SafeAreaView } from '@/components/staarwardd/in-room-panel';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { residenceTool, type ResidenceToolId } from '@/lib/staarwardd/residence-tools';
import { DevicesTool, MoreTool, RoomsTool, ScenesTool, SecurityTool, SettingsTool, StatusTool } from '@/components/staarwardd/residence-modules';

/** One STAAR Hub / Residence tool per visit: /residence-tools?tool=devices. Signed-in accounts only; guests never reach residence records. */
export default function ResidenceTools() {
  const { tool: raw } = useLocalSearchParams<{ tool?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const entry = residenceTool(raw);
  const open = (id: ResidenceToolId) => router.replace({ pathname: '/residence-tools', params: { tool: id } } as never);
  if (!entry) return <Redirect href={{ pathname: '/environment', params: { world: 'home' } } as never} />;
  const signedIn = Boolean(user && !user.is_demo);
  const id = entry.id;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 850, width: '100%', alignSelf: 'center', paddingBottom: 120 }}>
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/environment', params: { world: 'home' } } as never)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>STAAR Hub</Text>
      </Pressable>
      <Text testID="residence-tool-title" accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 28, fontWeight: '700' }}>{entry.name}</Text>
      <Text style={{ color: '#C5CEDB' }}>{entry.detail}</Text>
      {loading ? null : !signedIn ? <Text style={{ color: '#C5CEDB', lineHeight: 22 }}>Sign in with your own account to use {entry.name}.</Text>
        : id === 'rooms' ? <RoomsTool onOpen={open} />
        : id === 'devices' ? <DevicesTool />
        : id === 'security' ? <SecurityTool />
        : id === 'scenes' ? <ScenesTool />
        : id === 'status' ? <StatusTool onOpen={open} />
        : id === 'settings' ? <SettingsTool />
        : <MoreTool onOpen={open} />}
    </ScrollView>
  </SafeAreaView>;
}
