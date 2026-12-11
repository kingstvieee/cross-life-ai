import { Pressable, ScrollView, Text } from 'react-native';
// B279: tools open as glass over the room they belong to.
import { InRoomPanel as SafeAreaView } from '@/components/staarwardd/in-room-panel';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { workTool, type WorkToolId } from '@/lib/staarwardd/work-tools';
import { DocumentsTool, EmployerTool, FinanceTool, ImportTool, ProjectsTool, ScheduleTool, WorkforceTool } from '@/components/staarwardd/work-modules';

/** One STAAR Work tool per visit: /work-tools?tool=schedule. Signed-in accounts only; guests never reach account data. */
export default function WorkTools() {
  const { tool: raw } = useLocalSearchParams<{ tool?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const entry = workTool(raw);
  const open = (id: WorkToolId) => router.replace({ pathname: '/work-tools', params: { tool: id } } as never);
  if (!entry) return <Redirect href={{ pathname: '/environment', params: { world: 'work' } } as never} />;
  if (entry.id === 'calendar') return <Redirect href={{ pathname: '/connections', params: { world: 'work' } } as never} />;
  const signedIn = Boolean(user && !user.is_demo);
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 850, width: '100%', alignSelf: 'center', paddingBottom: 120 }}>
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/environment', params: { world: 'work' } } as never)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>STAAR Work</Text>
      </Pressable>
      <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 28, fontWeight: '700' }}>{entry.name}</Text>
      <Pressable testID="guardian-planning-tools" accessibilityRole="button" onPress={() => router.push({ pathname: '/room-tools', params: { world: 'work' } } as never)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}><Text style={{ color: '#F1DDAF', fontWeight: '700' }}>Guardian planning tools</Text></Pressable>
      <Text style={{ color: '#C5CEDB' }}>{entry.detail}</Text>
      {loading ? null : !signedIn ? <Text style={{ color: '#C5CEDB', lineHeight: 22 }}>Sign in with your own account to use {entry.name}.</Text>
        : entry.id === 'schedule' ? <ScheduleTool />
        : entry.id === 'projects' ? <ProjectsTool />
        : entry.id === 'finance' ? <FinanceTool />
        : entry.id === 'documents' ? <DocumentsTool />
        : entry.id === 'workforce' ? <WorkforceTool />
        : entry.id === 'import' ? <ImportTool onOpen={open} />
        : <EmployerTool onOpen={open} setup={entry.id === 'setup'} />}
    </ScrollView>
  </SafeAreaView>;
}
