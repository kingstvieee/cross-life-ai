import { workDestination } from '../scene-src/work-controls.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { accountStorageKey } from '@/src/account-storage';
import { decodeArrivalConsent, decodeArrivalPreference, permitsArrivalTime } from '@/src/guardian-greeting-policy';
import { useFocusEffect } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { hasNativeLockedInteriorReview, hasSignedWorkReview } from '@/generated/world-runtime';
import { useGuardianContext } from '@/components/staarwardd/guardian-context';
import { WorldScene } from '@/components/staarwardd/world-scene';
import { artworkForSignedInPortal, hasDiggitstaarStudio } from '@/components/staarwardd/locked-portal-artwork';
import { useAuth } from '@/src/auth';
import { relationshipNotesMode } from '@/src/relationship-notes';
import { roomTools } from '@/src/room-tools';
import { WORLD_BY_ID, worldConversation, type WorldId } from '@/lib/staarwardd/world-directory';

export default function Environment() {
  const { world: raw, variant: rawVariant, preview } = useLocalSearchParams<{ world?: string; variant?: string; preview?: string }>();
  const world: WorldId | 'hub' = typeof raw === 'string' && Object.prototype.hasOwnProperty.call(WORLD_BY_ID, raw) ? raw as WorldId : 'hub';
  const variant = world === 'relationships' && rawVariant === 'singles' ? 'singles' : 'realm';
  const router = useRouter();
  const guardianContext = useGuardianContext();
  // Return to an existing Hub rather than replacing the portal with a second Hub.
  // Expo Router replaces the current route when /hub is absent (e.g. a deep link).
  const returnToHub = () => router.dismissTo('/hub');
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
  const action = useCallback((value: string) => {
    if(world==='work'){
      const destination=workDestination(value,Boolean(user&&!user.is_demo));
      if(!destination)return;
      if(destination.pathname!=='/chat'){router.push(destination as never);return;}
    }
    if (value.startsWith('world:')) { router.replace({ pathname: '/environment', params: { world: value.slice(6) } } as never); return; }
    if (value === 'checkins') { router.push('/checkins' as never); return; }
    if (value === 'home:safety' && world === 'home') { router.push('/guardian-tools' as never); return; }
    if (value === 'diggitstaar:campaign' && world === 'diggitstaar') { router.push('/diggit-campaign' as never); return; }
    if (value === 'wellbeing:petcare' && world === 'wellbeing') { router.push('/petcare' as never); return; }
    if (value === 'events:discovery' && world === 'events') { router.push('/community-discovery' as never); return; }
    if (value === 'relationships:notes' && world === 'relationships') { router.push({ pathname: '/guardian-tools', params: { view: 'relationship-notes' } }); return; }
    if (value === 'staarsonic:track-sheet' && world === 'staarsonic') { router.push('/staarsonic-track-sheet' as never); return; }
    if (value === 'style:swap' && world === 'style') { router.push('/style-swap' as never); return; }
    if (value === 'connections') { router.push({ pathname: '/connections', params: { world } } as never); return; }
    if (value.startsWith('conversation:')) {
      const choice = WORLD_BY_ID[world]?.choices[Number(value.slice(13))];
      const conversation = choice && worldConversation(world, choice);
      if (conversation && user) guardianContext.show({ ...conversation, world });
    }
  }, [router, world, user, guardianContext]);
  const debugScene = __DEV__ && preview === 'geometry';
  const signedWork = hasSignedWorkReview && Platform.OS === 'ios' && world === 'work' && Boolean(user && !user.is_demo);
  const lockedInterior = Platform.OS === 'ios' && hasNativeLockedInteriorReview(world);
  // The Build 127 private package ships a locked 3D room for every portal
  // (ten worlds + Singles Lounge). When it is in the build, enter that room
  // instead of the flat artwork card.
  const build127Room = Platform.OS === 'ios' && world !== 'hub' &&
    process.env.EXPO_PUBLIC_BUILD127_LOCKED_REVIEW === '1';
  const showScene = debugScene || signedWork || lockedInterior || build127Room;
  // Every tool this portal offers stays one tap away inside its 3D room.
  const tools = roomTools(world, {
    choices: world === 'hub' ? [] : WORLD_BY_ID[world]?.choices ?? [],
    variant,
    signedIn: Boolean(user && !user.is_demo),
    relationshipNotes: relationshipNotesMode('relationship-notes', user) === 'relationship-notes',
    web: Platform.OS === 'web',
  });
  if (world !== 'hub' && !showScene) {
    const entry = WORLD_BY_ID[world];
    const privateStudio = Boolean(user && !user.is_demo && hasDiggitstaarStudio);
    const hero = !privateStudio && world === 'diggitstaar'
      ? artworkForSignedInPortal(world, variant, false)
      : artworkForSignedInPortal(world, variant);
    const button = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: '#74664C', borderRadius: 12 }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700' }}>{label}</Text>
    </Pressable>;
    return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          {button('All worlds', returnToHub)}
          {world === 'relationships' && button(variant === 'singles' ? 'Relationship Realm' : 'Singles Lounge',
            () => router.replace({ pathname: '/environment', params: { world, variant: variant === 'singles' ? 'realm' : 'singles' } } as never))}
        </View>
        <Text accessibilityRole="header" style={{ color: '#F1F4F8', fontSize: 29, fontWeight: '700' }}>{entry.name}</Text>
        <Image accessibilityLabel={world === 'diggitstaar' && !privateStudio ? 'DIGGITSTAAR entrance' : entry.name + ' interior'}
          source={hero} contentFit="contain" style={{ width: '100%', aspectRatio: 16 / 9 }} />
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
      </ScrollView>
    </SafeAreaView>;
  }
  if (!showScene) return <Redirect href="/hub" />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#030713' }}>
    <View style={{ paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', gap: 24 }}>
      <Pressable accessibilityRole="button" onPress={returnToHub} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E5EBF5' }}>All worlds</Text></Pressable>
      {world === 'relationships' && <Pressable accessibilityRole="button" accessibilityLabel={variant === 'singles' ? 'Open Relationship Realm' : 'Open Singles Lounge'} onPress={() => router.replace({ pathname: '/environment', params: { world, variant: variant === 'singles' ? 'realm' : 'singles' } } as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E3B6FF' }}>{variant === 'singles' ? 'Relationship Realm' : 'Singles Lounge'}</Text></Pressable>}
      {world === 'wellbeing' && <Pressable accessibilityRole="button" onPress={() => router.push('/petcare' as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E8D8AE' }}>Pet care</Text></Pressable>}
      {world !== 'hub' && <Pressable accessibilityRole="button" accessibilityLabel="Open this world's tools and connections" onPress={() => router.push({ pathname: '/connections', params: { world } } as never)} style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: '#E8D8AE', fontWeight: '700' }}>World tools</Text></Pressable>}
      {world !== 'hub' && <Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: '/environment', params: { world: 'hub' } } as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#C6D6EB' }}>Portal chamber</Text></Pressable>}
    </View>
    {tools.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={'Room tools'}
      style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 10, gap: 8 }}>
      {tools.map(tool => <Pressable key={tool.action} accessibilityRole="button" accessibilityLabel={tool.label} onPress={() => action(tool.action)}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: '#B89A5E', borderRadius: 22, backgroundColor: '#0E1522' }}>
        <Text style={{ color: '#F1DDAF', fontWeight: '600', fontSize: 13 }}>{tool.label}</Text>
      </Pressable>)}
    </ScrollView>}
    {debugScene && !signedWork && !lockedInterior && !build127Room && <View style={{ paddingHorizontal: 18, paddingVertical: 7, backgroundColor: '#17202B' }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700', fontSize: 12 }}>3D DEVELOPMENT PREVIEW</Text>
      <Text style={{ color: '#C5CEDB', fontSize: 11, lineHeight: 17 }}>Offline scene geometry only. Locked artwork, facial animation and final immersive set dressing are not yet approved or replaced.</Text>
    </View>}
    <View style={{ flex: 1 }}><WorldScene world={world} variant={variant} onAction={action} onGuardianArrival={onGuardianArrival} onGuardianModelReady={onGuardianModelReady} /></View>
  </SafeAreaView>;
}
