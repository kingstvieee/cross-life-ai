import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

/** B279: how much of the live room stays visible above a tool. */
export const ROOM_REVEAL = 0.2;

/** Routes that open as a glass panel over the room they were opened from. */
export const IN_ROOM_TOOL_ROUTES = [
  'room-tools', 'work-tools', 'studio-tools', 'residence-tools', 'connections', 'checkins',
  'guardian-tools', 'diggit-campaign', 'petcare', 'community-discovery', 'staarsonic-track-sheet',
  'style-swap', 'work-focus',
] as const;

/**
 * B279: a tool opened inside a portal stays inside it. The panel is a pane of glass
 * over the still-running 3D room: the room shows through the top of the screen,
 * and tapping it goes back into the room. Drop-in for SafeAreaView on a tool page;
 * the page's own opaque background is replaced by the glass.
 */
export function InRoomPanel({ style, edges, children }: { style?: StyleProp<ViewStyle>; edges?: readonly Edge[]; children?: ReactNode }) {
  const router = useRouter();
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceTransparencyEnabled?.().then(v => { if (live) setSolid(Boolean(v)); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceTransparencyChanged', v => setSolid(Boolean(v)));
    return () => { live = false; sub?.remove?.(); };
  }, []);
  const { backgroundColor: _drop, flex: _flex, ...own } = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const back = () => { if (router.canGoBack()) router.back(); };
  return <View style={s.fill} testID="in-room-panel">
    <Pressable accessibilityRole="button" accessibilityLabel="Back into the room" accessibilityHint="Closes this tool and returns you to the room" onPress={back} style={s.reveal} />
    <SafeAreaView edges={(edges ?? ['bottom', 'left', 'right']).filter(e => e !== 'top')} style={[s.sheet, own]}>
      {!solid && Platform.OS !== 'android' ? <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} /> : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: solid ? '#080B10' : 'rgba(8,11,16,0.74)' }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back into the room" onPress={back} style={s.grabberHit}><View style={s.grabber} /></Pressable>
      <View style={s.body}>{children}</View>
    </SafeAreaView>
  </View>;
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'transparent' },
  reveal: { height: `${ROOM_REVEAL * 100}%` },
  sheet: {
    flex: 1, overflow: 'hidden', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth * 2, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232,200,111,0.55)', backgroundColor: 'transparent',
  },
  grabberHit: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 40 },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(240,226,190,0.75)' },
  body: { flex: 1 },
});
