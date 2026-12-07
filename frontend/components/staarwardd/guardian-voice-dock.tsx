import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/src/auth';
import { useStaarAudio } from '@/lib/staarwardd/audio-provider';
import { useGuardianContext } from './guardian-context';
import { LinearGradient } from 'expo-linear-gradient';
import { WORLD_BY_ID, WORLD_TO_BACKEND_PORTAL, type WorldId } from '@/lib/staarwardd/world-directory';
import { GuardianConversation } from './guardian-conversation';

/** Mounted above the router: controls persist while navigating between all nine worlds. */
export function GuardianVoiceDock() {
  const { user } = useAuth();
  const audio = useStaarAudio();
  const router = useRouter();
  const pathname = usePathname();
  const route = useGlobalSearchParams<{ world?: string; variant?: string }>();
  const activeWorld = pathname === '/environment' ? route.world : pathname.startsWith('/world/') ? pathname.split('/')[2] : undefined;
  const worldId = typeof activeWorld === 'string' && Object.prototype.hasOwnProperty.call(WORLD_BY_ID, activeWorld) ? activeWorld : undefined;
  const context = useGuardianContext();
  const portal = worldId ? WORLD_TO_BACKEND_PORTAL[worldId as WorldId] : undefined;
  const open = (voiceIntent?: 'microphone') => context.show({ world: worldId, portal, voiceIntent });
  if (!user || pathname === '/chat' || pathname.startsWith('/auth')) return null;
  const audible = audio.audioHydrated && audio.master && audio.voice && !audio.speechQuiet && audio.volume > 0;
  const speaking = audio.speechPhase === 'speaking';
  const waiting = audio.speechPhase === 'waiting';
  const status = audio.accountSpeechQuiet ? 'ACCOUNT QUIET' : !audible ? 'SILENT' : speaking ? 'SPEAKING' : waiting ? 'PREPARING VOICE' : 'VOICE READY';
  const name = user.companion === 'kaia' ? 'Kaia' : user.companion === 'atlas' ? 'Atlas' : 'Guardian';
  if (context.active) return <View style={s.conversation} accessibilityViewIsModal>
    <LinearGradient pointerEvents="none" colors={['#5C493499', '#171211D9']} style={StyleSheet.absoluteFill} />
    <GuardianConversation key={String(user.user_id) + ':' + pathname + ':' + (context.active.world ?? '')} {...context.active} embedded onClose={context.close} />
  </View>;
  return <View pointerEvents="box-none" style={s.layer}>
    <View style={s.dock}>
      <View style={s.identity}><View style={[s.dot, !audible && s.off]} /><Text style={s.name}>{name}</Text><Text style={s.status}>{status}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={audio.accountSpeechQuiet ? 'Open account speech controls' : audible ? 'Mute Guardian everywhere' : 'Enable Guardian voice everywhere'} disabled={!audio.audioHydrated} onPress={() => {
        if (audio.accountSpeechQuiet) { router.push('/guardian-tools'); return; }
        if (audible) audio.setSpeechQuiet(true);
        else { audio.update({ master: true, voice: true }); audio.setSpeechQuiet(false); }
      }} style={s.action}><Ionicons name={audible ? 'volume-high-outline' : 'volume-mute-outline'} size={21} color="#E9EDF2" /></Pressable>
      {(speaking || waiting) && <Pressable accessibilityRole="button" accessibilityLabel="Stop Guardian speech" onPress={() => { audio.stopSpeech(); }} style={s.action}><Ionicons name="stop-circle-outline" size={21} color="#E9EDF2" /></Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Open microphone for Guardian conversation" onPress={() => open('microphone')} style={s.action}><Ionicons name="mic-outline" size={21} color="#E9EDF2" /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open Guardian conversation" onPress={() => open()} style={s.action}><Ionicons name="chatbubble-ellipses-outline" size={21} color="#E9EDF2" /></Pressable>
    </View>
  </View>;
}
const s=StyleSheet.create({
  conversation:{position:'absolute',bottom:0,left:0,right:0,height:'48%',maxWidth:720,width:'100%',alignSelf:'center',overflow:'hidden',borderTopLeftRadius:22,borderTopRightRadius:22,borderWidth:1,borderColor:'#D8B774',shadowColor:'#F6C96D',shadowOpacity:.35,shadowRadius:18,shadowOffset:{width:0,height:-3}},
  layer:{position:'absolute',bottom:10,left:12,right:12,alignItems:'center'},
  dock:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:8,borderRadius:26,borderWidth:1,borderColor:'#87929E',backgroundColor:'rgba(10,12,16,.96)',maxWidth:390,width:'100%'},
  identity:{flex:1,flexDirection:'row',alignItems:'center',gap:7},
  dot:{width:8,height:8,borderRadius:4,backgroundColor:'#D9E3F0'},off:{backgroundColor:'#747982'},
  name:{color:'#F4F5F7',fontSize:12,fontWeight:'700'},status:{color:'#B8C2D0',fontSize:9,letterSpacing:.7},
  action:{padding:8,borderRadius:16,borderWidth:1,borderColor:'#5C6671'}
});
