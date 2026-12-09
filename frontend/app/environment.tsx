import { workDestination } from '../scene-src/work-controls.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { accountStorageKey } from '@/src/account-storage';
import { decodeArrivalConsent, decodeArrivalPreference, permitsArrivalTime } from '@/src/guardian-greeting-policy';
import { useFocusEffect } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { hasNativeLockedInteriorReview, hasSignedWorkReview } from '@/generated/world-runtime';
import { useGuardianContext } from '@/components/staarwardd/guardian-context';
import { WorldScene } from '@/components/staarwardd/world-scene';
import { RoomStage } from '@/components/staarwardd/room-stage';
import { hasExactRoom } from '@/lib/staarwardd/room-art';
import { artworkForSignedInPortal, hasDiggitstaarStudio } from '@/components/staarwardd/locked-portal-artwork';
import { useAuth } from '@/src/auth';
import { relationshipNotesMode } from '@/src/relationship-notes';
import { roomTools } from '@/src/room-tools';
import { WORLD_BY_ID, worldConversation, type WorldId } from '@/lib/staarwardd/world-directory';
import { WORK_TOOLS, workTool, type WorkToolId } from '@/lib/staarwardd/work-tools';
import { STUDIO_GROUPS, STUDIO_TOOLS, studioTool, type StudioToolId } from '@/lib/staarwardd/studio-tools';
import { roomToolkit } from '@/lib/staarwardd/room-tools';
import { ROOM_CONTROL_REGISTRY } from '@/lib/staarwardd/room-controls';
import { RESIDENCE_TOOLS, residenceTool, type ResidenceToolId } from '@/lib/staarwardd/residence-tools';

// The app-wide Guardian dock floats over the bottom of every screen (bottom 10, about 62 high).
const GUARDIAN_DOCK_CLEARANCE = 80;

export default function Environment() {
  const { world: raw, variant: rawVariant, preview } = useLocalSearchParams<{ world?: string; variant?: string; preview?: string }>();
  const world: WorldId | 'hub' = typeof raw === 'string' && Object.prototype.hasOwnProperty.call(WORLD_BY_ID, raw) ? raw as WorldId : 'hub';
  const variant = world === 'relationships' && rawVariant === 'singles' ? 'singles' : 'realm';
  const router = useRouter();
  const guardianContext = useGuardianContext();
  // Return to an existing Hub rather than replacing the portal with a second Hub.
  // Expo Router replaces the current route when /hub is absent (e.g. a deep link).
  const returnToHub = () => router.dismissTo('/hub');
  // B266: leaving a room, the Guardian walks into a portal first; the scene reports when he is through (or at once
  // when he is not there). The room changes then, and he walks out of a portal in the next room.
  const [exitRequest, setExitRequest] = useState<{ to: string; nonce: number } | null>(null);
  const pendingLeave = useRef<null | (() => void)>(null);
  const finishLeave = useCallback(() => { const go = pendingLeave.current; pendingLeave.current = null; setExitRequest(null); go?.(); }, []);
  const leaveRoom = useCallback((to: string, go: () => void) => {
    if (pendingLeave.current) return;
    if (world === 'hub') { go(); return; }
    pendingLeave.current = go; setExitRequest({ to, nonce: Date.now() });
    setTimeout(() => { if (pendingLeave.current === go) finishLeave(); }, 3800);
  }, [world, finishLeave]);
  const { user, api } = useAuth();
  const audio = useStaarAudio();
  const [arrived, setArrived] = useState(false);
  const [rigReady,setRigReady]=useState(false);
  const onGuardianModelReady=useCallback(()=>setRigReady(true),[]);
  const [focused, setFocused] = useState(false);
  const attempted = useRef(false);
  const onGuardianArrival = useCallback(() => setArrived(true), []);
  useFocusEffect(useCallback(() => {setFocused(true); return () => setFocused(false);}, []));
  useEffect(() => {setArrived(false); setRigReady(false); attempted.current=false;}, [world,user?.user_id]);
  useEffect(() => {
    if (world !== 'work' || !arrived || !rigReady || !focused || !user || user.is_demo || user.cross_life_paused || attempted.current || !audio.audioHydrated || !audio.master || !audio.voice || audio.volume <= 0 || audio.speechQuiet || audio.accountSpeechQuiet || audio.voicePlaybackActive || audio.speechPhase !== 'idle') return;
    let active=true;
    const controller=new AbortController();
    void (async () => {
      const pref=decodeArrivalPreference(await AsyncStorage.getItem(accountStorageKey('staarwardd.guardian.proactive-greeting.v2',user.user_id)));
      const response=await api('/api/guardian/life-map/overview',{signal:controller.signal});
      if (!response.ok || !active) return;
      const consent=decodeArrivalConsent(await response.json());
      if (!active || attempted.current || !consent?.greetings || consent.privateMode || consent.speechQuiet || !permitsArrivalTime(new Date(),pref)) return;
      attempted.current=true;
      await audio.speak('Welcome to Work. Guardian is ready to help.',undefined,'guardian-synchronized');
    })().catch(()=>{});
    return () => {active=false;controller.abort();};
  },[world,arrived,rigReady,focused,user,api,audio.audioHydrated,audio.master,audio.voice,audio.volume,audio.speechQuiet,audio.accountSpeechQuiet,audio.voicePlaybackActive,audio.speechPhase,audio.speak]);
  const openWorkTool = useCallback((id: WorkToolId) => {
    if (id === 'calendar') router.push({ pathname: '/connections', params: { world: 'work' } } as never);
    else router.push({ pathname: '/work-tools', params: { tool: id } } as never);
  }, [router]);
  const openStudioTool = useCallback((id: StudioToolId) => router.push({ pathname: '/studio-tools', params: { tool: id } } as never), [router]);
  const openResidenceTool = useCallback((id: ResidenceToolId) => router.push({ pathname: '/residence-tools', params: { tool: id } } as never), [router]);
  const action = useCallback((value: string) => {
    if (value.startsWith('tool:')) {
      if (world === 'work') { const tool = workTool(value.slice(5)); if (tool) openWorkTool(tool.id); }
      if (world === 'diggitstaar') { const tool = studioTool(value.slice(5)); if (tool) openStudioTool(tool.id); }
      if (world === 'home') { const tool = residenceTool(value.slice(5)); if (tool) openResidenceTool(tool.id); }
      return;
    }
    if (value.startsWith('control:')) {
      const control = ROOM_CONTROL_REGISTRY[value.slice(8)];
      if (!control) return;
      if (control.status === 'nav' && control.action?.startsWith('world:')) { const target = control.action; leaveRoom(target, () => router.replace({ pathname: '/environment', params: { world: target.slice(6) } } as never)); return; }
      const toolWorld = control.world ?? (world === 'relationships' && variant === 'singles' ? 'singles' : world);
      router.push({ pathname: '/room-tools', params: { world: toolWorld, control: value.slice(8), ...(control.tool ? { tool: control.tool } : {}), ...(control.preset && Object.keys(control.preset).length ? { preset: JSON.stringify(control.preset) } : {}) } } as never);
      return;
    }
    if(world==='work'){
      const destination=workDestination(value,Boolean(user&&!user.is_demo));
      if(!destination)return;
      if(destination.pathname!=='/chat'){router.push(destination as never);return;}
    }
    if (value.startsWith('world:')) { leaveRoom(value, () => router.replace({ pathname: '/environment', params: { world: value.slice(6) } } as never)); return; }
    if (value === 'checkins') { router.push('/checkins' as never); return; }
    if (value === 'home:safety' && world === 'home') { router.push('/guardian-tools' as never); return; }
    if (value === 'diggitstaar:campaign' && world === 'diggitstaar') { router.push('/diggit-campaign' as never); return; }
    if (value === 'wellbeing:petcare' && world === 'wellbeing') { router.push('/petcare' as never); return; }
    if (value === 'events:discovery' && world === 'events') { router.push('/community-discovery' as never); return; }
    if (value === 'relationships:notes' && world === 'relationships') { router.push({ pathname: '/guardian-tools', params: { view: 'relationship-notes' } }); return; }
    if (value === 'staarsonic:track-sheet' && world === 'staarsonic') { router.push('/staarsonic-track-sheet' as never); return; }
    if (value === 'style:swap' && world === 'style') { router.push('/style-swap' as never); return; }
    if (value === 'room-tools:open') { router.push({ pathname: '/room-tools', params: { world: world === 'relationships' && variant === 'singles' ? 'singles' : world } } as never); return; }
    if (value === 'connections') { router.push({ pathname: '/connections', params: { world } } as never); return; }
    if (value.startsWith('conversation:')) {
      const choice = WORLD_BY_ID[world]?.choices[Number(value.slice(13))];
      const conversation = choice && worldConversation(world, choice);
      if (conversation && user) guardianContext.show({ ...conversation, world });
    }
  }, [router, world, user, guardianContext, variant, openWorkTool, openStudioTool, openResidenceTool, leaveRoom]);
  const debugScene = __DEV__ && preview === 'geometry';
  const signedIn = Boolean(user && !user.is_demo);
  const signedWork = hasSignedWorkReview && Platform.OS === 'ios' && world === 'work' && Boolean(user && !user.is_demo);
  // B265: the nine exact rooms open as your locked picture in 3D, with their painted controls and Tools sheet.
  // They come first; Work keeps its signed build, and the Build 127 rooms cover anything without an exact room.
  const exactRoom = world !== 'hub' && hasExactRoom(world, world === 'diggitstaar' ? Boolean(signedIn && hasDiggitstaarStudio) : true);
  const lockedInterior = Platform.OS === 'ios' && hasNativeLockedInteriorReview(world);
  // The Build 127 private package ships a locked 3D room for every portal
  // (ten worlds + Singles Lounge). When it is in the build, enter that room
  // instead of the flat artwork card.
  const build127Room = Platform.OS === 'ios' && world !== 'hub' &&
    process.env.EXPO_PUBLIC_BUILD127_LOCKED_REVIEW === '1';
  const showScene = debugScene || signedWork || (!exactRoom && (lockedInterior || build127Room));
  // Every tool this portal offers stays one tap away inside its 3D room.
  const roomToolList = [
    ...roomTools(world, {
      choices: world === 'hub' ? [] : WORLD_BY_ID[world]?.choices ?? [],
      variant,
      signedIn,
      relationshipNotes: relationshipNotesMode('relationship-notes', user) === 'relationship-notes',
      web: Platform.OS === 'web',
    }),
    ...(world === 'work' ? WORK_TOOLS.map(tool => ({ label: tool.name, action: 'tool:' + tool.id })) : []),
    ...(signedIn && world === 'home' ? RESIDENCE_TOOLS.filter(tool => tool.id !== 'more').map(tool => ({ label: tool.name, action: 'tool:' + tool.id })) : []),
    ...(signedIn && world === 'diggitstaar' ? STUDIO_TOOLS.map(tool => ({ label: tool.name, action: 'tool:' + tool.id })) : []),
    ...(signedIn && world !== 'home' && world !== 'hub' && roomToolkit(world) ? [{ label: roomToolkit(world)!.name + ' tools', action: 'room-tools:open' }] : []),
  ];
  // B261: a picture room opens straight into the room, full screen. Its tools are one tap away in a sheet.
  const [toolsOpen, setToolsOpen] = useState(false);
  if (world !== 'hub' && !showScene) {
    const entry = WORLD_BY_ID[world];
    const privateStudio = Boolean(user && !user.is_demo && hasDiggitstaarStudio);
    const hero = !privateStudio && world === 'diggitstaar'
      ? artworkForSignedInPortal(world, variant, false)
      : artworkForSignedInPortal(world, variant);
    const button = (label: string, onPress: () => void, testID?: string) => <Pressable testID={testID} accessibilityRole="button" onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: '#74664C', borderRadius: 12 }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>{label}</Text>
    </Pressable>;
    const exact = hasExactRoom(world, world === 'diggitstaar' ? privateStudio : true);
    const switchRealm = () => leaveRoom('world:relationships', () => router.replace({ pathname: '/environment', params: { world, variant: variant === 'singles' ? 'realm' : 'singles' } } as never));
    const leaveToHub = () => leaveRoom('world:hub', returnToHub);
    const realmLabel = variant === 'singles' ? 'Relationship Realm' : 'Singles Lounge';
    const label = world === 'diggitstaar' && !privateStudio ? 'DIGGITSTAAR entrance' : entry.name + ' interior';
    // The room's own tools, unchanged: shown below the picture for rooms without a picture room, in the Tools sheet otherwise.
    const tools = <>
      <Text style={{ color: '#C5CEDB', lineHeight: 21 }}>
        {world === 'diggitstaar' && !privateStudio ? 'Studio entrance. The locked interior is not available in this build.' : entry.detail}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {world === 'diggitstaar' && button('Campaign editor', () => router.push('/diggit-campaign' as never))}
        {world === 'events' && button('Toronto events', () => router.push('/community-discovery' as never))}
        {world === 'work' && button('Current Work', () => router.push('/work-focus' as never))}
        {world === 'wellbeing' && button('Check-ins', () => router.push('/checkins' as never))}
        {world === 'wellbeing' && button('Pet care', () => router.push('/petcare' as never))}
        {world === 'relationships' && variant === 'realm' && relationshipNotesMode('relationship-notes', user) === 'relationship-notes' &&
          button('Relationship notes', () => router.push({ pathname: '/guardian-tools', params: { view: 'relationship-notes' } }))}
        {world === 'staarsonic' && user && !user.is_demo && button('Track session sheet', () => router.push('/staarsonic-track-sheet' as never))}
        {world === 'style' && Platform.OS === 'web' && button('Style Swap', () => router.push('/style-swap' as never))}
        {button(world === 'home' ? 'Home connections and device setup' : world === 'diggitstaar' ? 'Canva account and designs' : 'Connection setup',
          () => router.push({ pathname: '/connections', params: { world } } as never))}
      </View>
      {world === 'work' && (['tools', 'connect'] as const).map(group => <View key={group} style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 19, fontWeight: '700' }}>{group === 'tools' ? 'Work tools' : 'Connect My Workplace'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {WORK_TOOLS.filter(tool => tool.group === group).map(tool => <View key={tool.id}>{button(tool.name, () => openWorkTool(tool.id))}</View>)}
        </View>
      </View>)}
      {world !== 'home' && user && !user.is_demo && roomToolkit(world) && <View style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 19, fontWeight: '700' }}>{roomToolkit(world)!.name} tools</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {button('Open tools', () => router.push({ pathname: '/room-tools', params: { world: variant === 'singles' ? 'singles' : world } } as never), 'room-tools-open')}
        </View>
      </View>}
      {world === 'home' && user && !user.is_demo && <View style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 19, fontWeight: '700' }}>Residence tools</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {RESIDENCE_TOOLS.filter(tool => tool.id !== 'more').map(tool => <View key={tool.id}>{button(tool.name, () => openResidenceTool(tool.id), 'residence-tool-' + tool.id)}</View>)}
        </View>
      </View>}
      {world === 'diggitstaar' && user && !user.is_demo && STUDIO_GROUPS.map(group => <View key={group.id} style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 19, fontWeight: '700' }}>{group.name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {STUDIO_TOOLS.filter(tool => tool.group === group.id).map(tool => <View key={tool.id}>{button(tool.name, () => openStudioTool(tool.id))}</View>)}
        </View>
      </View>)}
    </>;
    if (exact) return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#030713' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
        {button('All worlds', leaveToHub)}
        <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: '#F1F4F8', fontSize: 17, fontWeight: '700' }}>{entry.name}</Text>
        {world === 'relationships' && button(realmLabel, switchRealm)}
        {button('Tools', () => setToolsOpen(true), 'room-tools-open')}
      </View>
      {/* The room itself, full screen: the whole approved picture is always in view and the room carries on around it. */}
      <View style={{ flex: 1, paddingBottom: GUARDIAN_DOCK_CLEARANCE }}>
        <RoomStage world={world} variant={variant} hero={hero} onAction={action} readOnly={!user} exact label={label} exitRequest={exitRequest} onGuardianExitDone={finishLeave} />
      </View>
      {toolsOpen && <View testID="room-tools-sheet" accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, backgroundColor: '#030713E6' }}>
        <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 64, paddingBottom: GUARDIAN_DOCK_CLEARANCE + 18, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text accessibilityRole="header" style={{ flex: 1, color: '#F1F4F8', fontSize: 25, fontWeight: '700' }}>{entry.name} tools</Text>
            {button('Back to the room', () => setToolsOpen(false), 'room-tools-close')}
          </View>
          {/* The room's Guardian conversations: the same three choices the room's bar offers in the scene. */}
          {entry.choices.length > 0 && <View style={{ gap: 10 }}>
            <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 19, fontWeight: '700' }}>Ask the Guardian</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {entry.choices.map((choice, index) => <View key={choice}>{button(choice, () => { setToolsOpen(false); action('conversation:' + index); })}</View>)}
            </View>
          </View>}
          {tools}
        </ScrollView>
      </View>}
    </SafeAreaView>;
    return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          {button('All worlds', leaveToHub)}
          {world === 'relationships' && button(realmLabel, switchRealm)}
        </View>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 29, fontWeight: '700' }}>{entry.name}</Text>
        <RoomStage world={world} variant={variant} hero={hero} onAction={action} readOnly={!user} exact={false} label={label} exitRequest={exitRequest} onGuardianExitDone={finishLeave} />
        {tools}
      </ScrollView>
    </SafeAreaView>;
  }
  if (!showScene) return <Redirect href="/hub" />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#030713' }}>
    <View style={{ paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', gap: 24 }}>
      <Pressable accessibilityRole="button" onPress={() => leaveRoom('world:hub', returnToHub)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E5EBF5' }}>All worlds</Text></Pressable>
      {world === 'relationships' && <Pressable accessibilityRole="button" accessibilityLabel={variant === 'singles' ? 'Open Relationship Realm' : 'Open Singles Lounge'} onPress={() => leaveRoom('world:relationships', () => router.replace({ pathname: '/environment', params: { world, variant: variant === 'singles' ? 'realm' : 'singles' } } as never))} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E3B6FF' }}>{variant === 'singles' ? 'Relationship Realm' : 'Singles Lounge'}</Text></Pressable>}
      {world === 'wellbeing' && <Pressable accessibilityRole="button" onPress={() => router.push('/petcare' as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E8D8AE' }}>Pet care</Text></Pressable>}
      {world !== 'hub' && <Pressable accessibilityRole="button" accessibilityLabel="Open this world's tools and connections" onPress={() => router.push({ pathname: '/connections', params: { world } } as never)} style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: '#E8D8AE', fontWeight: '700' }}>World tools</Text></Pressable>}
      {world !== 'hub' && <Pressable accessibilityRole="button" onPress={() => leaveRoom('world:hub', () => router.replace({ pathname: '/environment', params: { world: 'hub' } } as never))} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#C6D6EB' }}>Portal chamber</Text></Pressable>}
    </View>
    {roomToolList.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={'Room tools'}
      style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 10, gap: 8 }}>
      {roomToolList.map(tool => <Pressable key={tool.action} accessibilityRole="button" accessibilityLabel={tool.label} onPress={() => action(tool.action)}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: '#B89A5E', borderRadius: 22, backgroundColor: '#0E1522' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '600', fontSize: 13 }}>{tool.label}</Text>
      </Pressable>)}
    </ScrollView>}
    {debugScene && !signedWork && !lockedInterior && !build127Room && <View style={{ paddingHorizontal: 18, paddingVertical: 7, backgroundColor: '#17202B' }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700', fontSize: 12 }}>3D DEVELOPMENT PREVIEW</Text>
      <Text style={{ color: '#C5CEDB', fontSize: 11, lineHeight: 17 }}>Offline scene geometry only. Locked artwork, facial animation and final immersive set dressing are not yet approved or replaced.</Text>
    </View>}
    <View style={{ flex: 1 }}><WorldScene world={world} variant={variant} onAction={action} onGuardianArrival={onGuardianArrival} onGuardianModelReady={onGuardianModelReady} exitRequest={exitRequest} onGuardianExitDone={finishLeave} /></View>
  </SafeAreaView>;
}
