import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { PortalConnections } from '@/components/staarwardd/portal-connections';
import { useLockedRoomArtwork } from '@/components/staarwardd/use-locked-room-artwork';
import { WorldScene } from '@/components/staarwardd/world-scene';
import { artworkForSignedInPortal, hasDiggitstaarStudio } from '@/components/staarwardd/locked-portal-artwork';
import { hasPackagedPortalRooms } from '@/generated/world-runtime';
import { useAuth } from '@/src/auth';
import { relationshipNotesMode } from '@/src/relationship-notes';
import { WORLD_BY_ID, worldConversation, type WorldId } from '@/lib/staarwardd/world-directory';

export default function Environment() {
  const { world: raw, variant: rawVariant, preview } = useLocalSearchParams<{ world?: string; variant?: string; preview?: string }>();
  const world: WorldId | 'hub' = typeof raw === 'string' && Object.prototype.hasOwnProperty.call(WORLD_BY_ID, raw) ? raw as WorldId : 'hub';
  const variant = world === 'relationships' && rawVariant === 'singles' ? 'singles' : 'realm';
  const router = useRouter();
  // Return to an existing Hub rather than replacing the portal with a second Hub.
  // Expo Router replaces the current route when /hub is absent (e.g. a deep link).
  const returnToHub = () => router.dismissTo('/hub');
  const { user } = useAuth();
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios' || !hasPackagedPortalRooms) return;
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { if (active) setReduceMotion(value); });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => { if (active) setReduceMotion(true); });
    return () => { active = false; subscription.remove(); };
  }, []);
  const [readyRoom, setReadyRoom] = useState<string | null>(null);
  const [failedRoom, setFailedRoom] = useState<string | null>(null);
  const [setupFor, setSetupFor] = useState<{ world: WorldId; owner: string } | null>(null);
  const owner = user && !user.is_demo ? user.user_id : null;
  const roomKey = JSON.stringify([owner, world, variant, reduceMotion]);
  const onRoomReady = useCallback(() => setReadyRoom(roomKey), [roomKey]);
  useEffect(() => { setReadyRoom(null); setFailedRoom(null); }, [roomKey]);
  const onRoomUnavailable = useCallback(() => setFailedRoom(roomKey), [roomKey]);
  const setupVisible = owner !== null && setupFor?.owner === owner && setupFor.world === world;
  const closeSetup = useCallback(() => setSetupFor(null), []);
  useEffect(() => { closeSetup(); }, [closeSetup, owner, world, variant]);
  const openSetup = useCallback(() => {
    if (owner && world !== 'hub') setSetupFor({ world, owner });
  }, [owner, world]);
  const action = useCallback((value: string) => {
    if (value.startsWith('world:')) { router.replace({ pathname: '/environment', params: { world: value.slice(6) } } as never); return; }
    if (owner && (world === 'home' || world === 'wellbeing') && value === 'checkins') { router.push('/checkins'); return; }
    if (owner && world === 'wellbeing' && value === 'petcare') { router.push('/petcare'); return; }
    if (owner && world === 'work' && value === 'work-focus') { router.push('/work-focus'); return; }
    if (owner && world === 'events' && value === 'community-discovery') { router.push('/community-discovery'); return; }
    if (owner && world === 'staarsonic' && value === 'track-sheet') { router.push('/staarsonic-track-sheet'); return; }
    if (owner && world === 'diggitstaar' && value === 'diggit-campaign') { router.push('/diggit-campaign'); return; }
    if (owner && world === 'relationships' && variant === 'realm' && value === 'relationship-notes'
      && relationshipNotesMode(value, user) === 'relationship-notes') {
      router.push({ pathname: '/guardian-tools', params: { view: 'relationship-notes' } });
      return;
    }
    if (value === 'connections') { openSetup(); return; }
    if (value.startsWith('conversation:')) {
      const choice = WORLD_BY_ID[world]?.choices[Number(value.slice(13))];
      const conversation = choice && worldConversation(world, choice);
      if (conversation) router.push({ pathname: '/chat', params: conversation } as never);
    }
  }, [openSetup, owner, router, user, variant, world]);
  const setupOverlay = setupVisible ? (
    <Modal transparent visible animationType="fade" onRequestClose={closeSetup}>
      <SafeAreaView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' }}>
        <View accessibilityViewIsModal style={{ height: '82%', backgroundColor: '#080B10', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }}>
          <PortalConnections world={world} onClose={closeSetup} closeLabel="Back to portal" />
        </View>
      </SafeAreaView>
    </Modal>
  ) : null;
  const debugScene = __DEV__ && preview === 'geometry';
  const studioArtworkAllowed = world !== 'diggitstaar' || hasDiggitstaarStudio;
  const masterSource = artworkForSignedInPortal(world === 'hub' ? 'home' : world, variant, studioArtworkAllowed && owner !== null);
  const selectedArtwork = useLockedRoomArtwork(roomKey, masterSource,
    !debugScene && Platform.OS === 'ios' && world !== 'hub' && owner !== null &&
    hasPackagedPortalRooms && studioArtworkAllowed && reduceMotion !== null);
  if (world !== 'hub' && !debugScene) {
    const entry = WORLD_BY_ID[world];
    const showRoom = Platform.OS === 'ios' && owner !== null && hasPackagedPortalRooms && failedRoom !== roomKey && reduceMotion !== null && !!selectedArtwork?.payload;
    const privateStudio = Boolean(user && !user.is_demo && hasDiggitstaarStudio);
    const hero = !privateStudio && world === 'diggitstaar'
      ? artworkForSignedInPortal(world, variant, false)
      : artworkForSignedInPortal(world, variant);
    const sceneArtwork = <Image
      accessibilityLabel={world === 'diggitstaar' && !privateStudio ? 'DIGGITSTAAR entrance' : entry.name + ' interior'}
      source={hero} contentFit="contain" style={{ width: '100%', aspectRatio: 16 / 9 }} />;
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
        {showRoom ? <View style={{ height: 440, backgroundColor: '#080B10' }}>
          <WorldScene key={roomKey} world={world} variant={variant} onAction={action} embedded
            approvedRoomOnly lockedRoomArtwork={selectedArtwork?.payload} onSceneUnavailable={onRoomUnavailable} onSceneReady={onRoomReady} reduceGuardianMotion={reduceMotion !== false} />
          {readyRoom !== roomKey && <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', backgroundColor: '#080B10' }}>
            {sceneArtwork}
          </View>}
        </View> : sceneArtwork}
        {(failedRoom === roomKey || selectedArtwork?.failed) && <Text accessibilityRole="alert" style={{ color: '#F1DDAF' }}>The interactive room couldn’t load. Portal tools are still below.</Text>}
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
          {owner && button(world === 'home' ? 'Home connections and device setup' : world === 'diggitstaar' ? 'Canva account and designs' : 'Connection setup', openSetup)}
        </View>
      </ScrollView>
      {setupOverlay}
    </SafeAreaView>;
  }
  if (!debugScene) return <Redirect href="/hub" />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#030713' }}>
    <View style={{ paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', gap: 24 }}>
      <Pressable accessibilityRole="button" onPress={returnToHub} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E5EBF5' }}>All worlds</Text></Pressable>
      {world === 'relationships' && <Pressable accessibilityRole="button" accessibilityLabel={variant === 'singles' ? 'Open Relationship Realm' : 'Open Singles Lounge'} onPress={() => router.replace({ pathname: '/environment', params: { world, variant: variant === 'singles' ? 'realm' : 'singles' } } as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E3B6FF' }}>{variant === 'singles' ? 'Relationship Realm' : 'Singles Lounge'}</Text></Pressable>}
      {world === 'wellbeing' && <Pressable accessibilityRole="button" onPress={() => router.push('/petcare' as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#E8D8AE' }}>Pet care</Text></Pressable>}
      {owner && world !== 'hub' && <Pressable accessibilityRole="button" accessibilityLabel="Open this world's tools and connections" onPress={openSetup} style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: '#E8D8AE', fontWeight: '700' }}>World tools</Text></Pressable>}
      {world !== 'hub' && <Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: '/environment', params: { world: 'hub' } } as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#C6D6EB' }}>Portal chamber</Text></Pressable>}
    </View>
    <View style={{ paddingHorizontal: 18, paddingVertical: 7, backgroundColor: '#17202B' }}>
      <Text style={{ color: '#F1DDAF', fontWeight: '700', fontSize: 12 }}>3D DEVELOPMENT PREVIEW</Text>
      <Text style={{ color: '#C5CEDB', fontSize: 11, lineHeight: 17 }}>Offline scene geometry only. Locked artwork, facial animation and final immersive set dressing are not yet approved or replaced.</Text>
    </View>
    <View style={{ flex: 1 }}><WorldScene world={world} variant={variant} onAction={action} /></View>
    {setupOverlay}
  </SafeAreaView>;
}
