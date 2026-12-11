import { Pressable, ScrollView, Text } from 'react-native';
// B279: tools open as glass over the room they belong to.
import { InRoomPanel as SafeAreaView } from '@/components/staarwardd/in-room-panel';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { studioTool, type StudioToolId } from '@/lib/staarwardd/studio-tools';
import { AnalyticsTool, AssetsTool, BrandTool, CalendarTool, CampaignTool, DashboardTool, EditorTool, GmailTool, IntegrationsTool, JobsTool, LeadsTool,
  ProjectsTool, ScriptsTool, TeamTool, VoiceTool, WebsiteTool, WorkflowTool, WorkloadTool } from '@/components/staarwardd/studio-modules';

/** One DIGGITSTAAR studio tool per visit: /studio-tools?tool=scripts. Signed-in accounts only; guests never reach studio data. */
export default function StudioTools() {
  const { tool: raw } = useLocalSearchParams<{ tool?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const entry = studioTool(raw);
  const open = (id: StudioToolId) => router.replace({ pathname: '/studio-tools', params: { tool: id } } as never);
  if (!entry) return <Redirect href={{ pathname: '/environment', params: { world: 'diggitstaar' } } as never} />;
  const signedIn = Boolean(user && !user.is_demo);
  const id = entry.id;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 850, width: '100%', alignSelf: 'center', paddingBottom: 120 }}>
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/environment', params: { world: 'diggitstaar' } } as never)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>DIGGITSTAAR</Text>
      </Pressable>
      <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 28, fontWeight: '700' }}>{entry.name}</Text>
      <Pressable testID="guardian-planning-tools" accessibilityRole="button" onPress={() => router.push({ pathname: '/room-tools', params: { world: 'diggitstaar' } } as never)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#74664C' }}><Text style={{ color: '#F1DDAF', fontWeight: '700' }}>Guardian planning tools</Text></Pressable>
      <Text style={{ color: '#C5CEDB' }}>{entry.detail}</Text>
      {loading ? null : !signedIn ? <Text style={{ color: '#C5CEDB', lineHeight: 22 }}>Sign in with your own account to use {entry.name}.</Text>
        : id === 'gmail' ? <GmailTool />
        : id === 'video' ? <JobsTool key="video" kind="video" />
        : id === 'images' ? <JobsTool key="image" kind="image" />
        : id === 'scripts' ? <ScriptsTool />
        : id === 'voice' ? <VoiceTool onOpen={open} />
        : id === 'brand' ? <BrandTool />
        : id === 'campaign' ? <CampaignTool />
        : id === 'editor' ? <EditorTool onOpen={open} />
        : id === 'workflow' ? <WorkflowTool />
        : id === 'leads' ? <LeadsTool onOpen={open} />
        : id === 'integrations' ? <IntegrationsTool onOpen={open} />
        : id === 'dashboard' ? <DashboardTool onOpen={open} />
        : id === 'projects' ? <ProjectsTool onOpen={open} />
        : id === 'workload' ? <WorkloadTool onOpen={open} />
        : id === 'calendar' ? <CalendarTool />
        : id === 'assets' ? <AssetsTool />
        : id === 'analytics' ? <AnalyticsTool />
        : id === 'team' ? <TeamTool />
        : <WebsiteTool onOpen={open} />}
    </ScrollView>
  </SafeAreaView>;
}
