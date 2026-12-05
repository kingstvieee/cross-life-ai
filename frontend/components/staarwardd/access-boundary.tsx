import { Fragment, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRootNavigationState, useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { backendUrl } from "@/src/backend-config";
import { enabledLoginProviders } from "@/src/login-provider-availability";
import { fetchProviderStatus, PROVIDER_STATUS_WAKE_NOTICE_MS } from "@/src/provider-status";
import { useStartupReplay } from "./startup-film";
import { PORTALS } from "@/lib/staarwardd/portal-data";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Onboarding from '@/app/onboarding';
import { BlurView } from 'expo-blur';
import { StaarAudioProvider } from '@/lib/staarwardd/audio-provider';
import { WorldHub } from './world-hub';
import { portalDestination } from "@/src/scene-events";
import { AccessField } from './access-field';

export function AccessBoundary({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [showSignIn, setShowSignIn] = useState(false);
  const pendingGuestPortal = useRef<string | null>(null);
  const accountId = user && !user.is_demo ? user.user_id : null;
  useEffect(() => {
    if (accountId) setShowSignIn(false);
  }, [accountId]);
  useEffect(() => {
    if (loading || accountId || showSignIn) return;
    const controller = new AbortController();
    // Wake the identity service while the guest explores the Hub, so opening
    // sign-in does not begin with a Render cold-start delay.
    void fetchProviderStatus(backendUrl("/api/auth/providers"), { signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [loading, accountId, showSignIn]);

  if (loading) return <View style={styles.page}><ActivityIndicator accessibilityLabel="Checking session" /></View>;
  if (user && !user.is_demo) return <Fragment key={user.user_id}>{user.onboarding_complete
    ? <>{children}<ResumeGuestPortal pending={pendingGuestPortal} /></>
    : <Onboarding />}</Fragment>;

  const closeSignIn = () => {
    pendingGuestPortal.current = null;
    setShowSignIn(false);
  };
  const openSignIn = (world?: string) => {
    pendingGuestPortal.current = portalDestination(world);
    setShowSignIn(true);
  };
  // Guests start in the locked Home and may open read-only local previews.
  // Account providers and private routes stay unmounted until sign-in.
  return (
    <StaarAudioProvider>
      {Platform.OS === 'web' && showSignIn
        ? <SignInScreen onBackToHub={closeSignIn} backLabel={pendingGuestPortal.current ? 'Back to portal' : 'Back to Home'} />
        : <WorldHub onSignIn={openSignIn} />}
      <Modal visible={Platform.OS !== 'web' && showSignIn} animationType="fade" presentationStyle="overFullScreen" transparent
        onRequestClose={closeSignIn}>
        <SignInScreen onBackToHub={closeSignIn} backLabel={pendingGuestPortal.current ? 'Back to portal' : 'Back to Home'} />
      </Modal>
    </StaarAudioProvider>
  );
}

/** A guest can explicitly continue a preview after authentication and onboarding. */
function ResumeGuestPortal({ pending }: { pending: { current: string | null } }) {
  const router = useRouter();
  const navigation = useRootNavigationState();
  useEffect(() => {
    if (!navigation?.key) return;
    const world = portalDestination(pending.current);
    if (!world) return;
    pending.current = null;
    router.push({ pathname: '/environment', params: { world } } as never);
  }, [navigation?.key, pending, router]);
  return null;
}

export function SignInScreen({ onBackToHub, backLabel = 'Back to Home' }: { onBackToHub?: () => void; backLabel?: string } = {}) {
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const replay = useStartupReplay();
  const router = useRouter();
  const [enabled, setEnabled] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(true);
  const [checks, setChecks] = useState(0);
  const [providerCheckFailed, setProviderCheckFailed] = useState(false);
  const [wakingService, setWakingService] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setChecking(true); setWakingService(false); setProviderCheckFailed(false); setEnabled([]); setError('');
    const wakeNotice = setTimeout(() => { if (active) setWakingService(true); }, PROVIDER_STATUS_WAKE_NOTICE_MS);
    const failCheck = () => {
      if (!active) return;
      setEnabled([]); setProviderCheckFailed(true); setChecking(false); setWakingService(false);
      setError('Secure sign-in could not be reached. Retry, or go back to explore the portals.');
    };
    void fetchProviderStatus(backendUrl("/api/auth/providers"), { signal: controller.signal })
      .then(data => {
        if (active && !controller.signal.aborted) setEnabled(enabledLoginProviders(data, Platform.OS !== 'web'));
      }).catch(() => { if (!controller.signal.aborted) failCheck(); })
      .finally(() => { clearTimeout(wakeNotice); if (active) { setChecking(false); setWakingService(false); } });
    return () => { active = false; clearTimeout(wakeNotice); controller.abort(); };
  }, [checks]);
  const connect = async (name: string) => {
    if (busy) return;
    setBusy(name); setError('');
    try {
      if (await signIn(name.toLowerCase()) && !onBackToHub) router.replace('/');
    } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in could not finish. Please try again.'); }
    finally { setBusy(null); }
  };
  return <ScrollView style={styles.screen} contentContainerStyle={[styles.entry, { paddingTop: insets.top }]} showsVerticalScrollIndicator={false}>
    <View style={styles.hero}>
      <Image source={require("@/assets/images/staarwardd/guardian-toronto.png")} style={styles.heroImage} accessibilityLabel="Guardian above cinematic Toronto" />
      <LinearGradient colors={["rgba(2,3,5,0.18)", "rgba(2,3,5,0.08)", "#030405"]} locations={[0, 0.48, 1]} style={StyleSheet.absoluteFill} />
      <AccessField />
      <View style={styles.heroHeader}><Ionicons name="shield-outline" size={19} color="#DCE2E8" /><Text style={styles.wordmark}>STAARWAARDD</Text><Text style={styles.edition}>HUB</Text></View>
      <View style={styles.heroCaption}><View style={styles.rule} /><Text style={styles.overline}>TEN WORLDS. ONE PRESENCE.</Text></View>
    </View>
    <LinearGradient colors={["#8D959E", "#30363D", "#A9B1BA", "#24292F"]} locations={[0, 0.28, 0.64, 1]} style={styles.chromeFrame}>
      <BlurView intensity={40} tint="dark" style={styles.accessPanel}>
        <View style={styles.panelTop}><Text style={styles.overline}>YOUR PRIVATE UNIVERSE</Text><Ionicons name="sparkles-outline" size={17} color="#BDC5CF" /></View>
        <Text style={styles.entryTitle}>Your universe{ '\n' }awaits.</Text>
        <Text style={styles.entryCopy}>Your life. Your worlds. All connected.</Text>
        <View style={styles.providerStack}>
          {[
            { id: 'apple', label: 'Apple', glyph: '' },
            { id: 'google', label: 'Google', glyph: 'G' },
            { id: 'microsoft', label: 'Microsoft / Outlook', glyph: '⊞' },
            { id: 'yahoo', label: 'Yahoo', glyph: 'Y!' },
            { id: 'email', label: 'Email', glyph: '' },
          ].map(({ id, label, glyph }) => {
            const ready = enabled.includes(id);
            return <Pressable key={id} disabled={!ready || Boolean(busy)} accessibilityRole="button" accessibilityLabel={"Continue with " + label + (ready ? "" : ", unavailable")} accessibilityState={{ disabled: !ready || Boolean(busy), busy: busy === id }}
              style={({ pressed }) => [styles.provider, pressed && styles.pressed]}
              onPress={() => void connect(id)}>
              <View style={styles.providerIcon}>{id === "email" || id === "apple" ? <Ionicons name={id === "apple" ? "logo-apple" : "mail-outline"} size={19} color="#DDE2E9" /> : <Text style={styles.providerGlyph}>{glyph}</Text>}</View>
              <Text style={styles.providerLabel}>Continue with {label}</Text>
              {busy === id ? <ActivityIndicator color="#CFD6DE" /> : !ready ? <Text style={styles.soon}>{checking ? (wakingService ? 'WAKING SERVICE' : 'CHECKING') : 'UNAVAILABLE'}</Text> : <Ionicons name="arrow-forward" size={16} color="#CFD6DE" />}
            </Pressable>;
          })}
        </View>
        {wakingService && checking ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Waking the secure sign-in service. This can take up to a minute after inactivity.</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.copy}>{error}</Text> : null}
        {providerCheckFailed && !checking && <Pressable accessibilityRole="button" accessibilityLabel="Retry sign-in check"
          style={styles.retry} onPress={() => setChecks(value => value + 1)}><Text style={styles.providerLabel}>Retry sign-in check</Text></Pressable>}
        <View style={styles.dividerRow}><View style={styles.divider} /><Text style={styles.dividerText}>DISCOVER FIRST</Text><View style={styles.divider} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBackToHub ?? (() => router.replace("/guest"))} style={({ pressed }) => [pressed && styles.pressed]}>
          <LinearGradient colors={["#F2F5F7", "#A3ADB8", "#E5E9EE"]} locations={[0, 0.53, 1]} style={styles.guestButton}>
            <Ionicons name="planet-outline" size={19} color="#12161B" /><Text style={styles.guestLabel}>{backLabel}</Text><Ionicons name="arrow-forward" size={18} color="#12161B" />
          </LinearGradient>
        </Pressable>
        <View style={styles.privateNote}><Ionicons name="lock-closed-outline" size={12} color="#858F9C" /><Text style={styles.privateText}>Sign in to enter a portal</Text></View>
      </BlurView>
    </LinearGradient>
    <View style={styles.portalStrip}>{PORTALS.slice(0, 3).map(item => <View key={item.id} style={styles.portalThumb}><Image source={item.image} style={styles.thumbImage} /><LinearGradient colors={["transparent", "rgba(0,0,0,0.88)"]} style={StyleSheet.absoluteFill} /><Text style={styles.thumbLabel}>{item.name.toUpperCase()}</Text></View>)}</View>
    <Pressable accessibilityRole="button" accessibilityLabel="Replay startup film" onPress={replay}><Text style={styles.entryFooter}>REPLAY THE ENTRANCE</Text></Pressable>
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#030405" },
  entry: { flexGrow: 1, backgroundColor: "#030405", alignItems: "center", paddingBottom: 32 },
  hero: { width: "100%", height: 300, maxWidth: 1100, overflow: "hidden", backgroundColor: "#090C11" },
  heroImage: { width: "100%", height: "100%", resizeMode: "contain", opacity: 0.82 },
  nativeHero: { flex: 1, alignItems: "center", justifyContent: "center" },
  orbitOuter: { width: 220, height: 220, borderRadius: 110, borderWidth: 1, borderColor: "#67727F", alignItems: "center", justifyContent: "center", backgroundColor: "#080C12" },
  orbitInner: { width: 180, height: 180, borderRadius: 90, borderWidth: 2, borderColor: "#B9C3CF", alignItems: "center", justifyContent: "center" },
  heroHeader: { position: "absolute", top: 28, left: 24, right: 24, flexDirection: "row", alignItems: "center", gap: 10 },
  wordmark: { color: "#ECF0F5", fontSize: 14, fontWeight: "800", letterSpacing: 3 },
  edition: { color: "#87919C", fontSize: 9, letterSpacing: 2, marginLeft: "auto" },
  heroCaption: { position: "absolute", bottom: 48, left: 28, right: 28, flexDirection: "row", gap: 12, alignItems: "center" },
  rule: { width: 25, height: 1, backgroundColor: "#B0B8C1" },
  overline: { color: "#AAB3BE", fontSize: 9, fontWeight: "600", letterSpacing: 2.4 },
  chromeFrame: { width: "90%", maxWidth: 420, padding: 1, borderRadius: 25, marginTop: -28 },
  accessPanel: { backgroundColor: "rgba(10,12,16,.84)", borderRadius: 24, padding: 24, overflow: 'hidden' },
  panelTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 17 },
  entryTitle: { fontSize: 35, fontWeight: "700", letterSpacing: -1.3, color: "#F1F4F8", lineHeight: 42 },
  entryCopy: { fontSize: 13, lineHeight: 20, color: "#939EAC", marginTop: 5, marginBottom: 24 },
  providerStack: { gap: 10 },
  provider: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: "#363E49", backgroundColor: "#141920", flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 12 },
  retry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  providerIcon: { width: 20, alignItems: "center" },
  providerGlyph: { color: "#DDE2E9", fontSize: 19, fontWeight: "600" },
  providerLabel: { flex: 1, color: "#D8DEE6", fontSize: 13, fontWeight: "500" },
  soon: { color: "#737F8D", fontSize: 8, fontWeight: "600", letterSpacing: 1.4 },
  pressed: { opacity: 0.75 },
  dividerRow: { flexDirection: "row", gap: 12, alignItems: "center", marginVertical: 21 },
  divider: { flex: 1, height: 1, backgroundColor: "#282F38" },
  dividerText: { fontSize: 8, color: "#727E8D", letterSpacing: 1.8 },
  guestButton: { minHeight: 52, borderRadius: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  guestLabel: { color: "#101419", fontSize: 14, fontWeight: "700", flex: 1 },
  privateNote: { marginTop: 15, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  privateText: { color: "#858F9C", fontSize: 10 },
  portalStrip: { width: "90%", maxWidth: 420, flexDirection: "row", gap: 10, marginTop: 22 },
  portalThumb: { height: 68, flex: 1, borderRadius: 10, borderWidth: 1, borderColor: "#353D48", overflow: "hidden", justifyContent: "flex-end" },
  thumbImage: { position: "absolute", width: "100%", height: "100%", resizeMode: "cover", opacity: 0.65 },
  thumbLabel: { color: "#C4CCD5", fontSize: 7, fontWeight: "700", letterSpacing: 1.3, padding: 9 },
  entryFooter: { color: "#626D7B", fontSize: 8, letterSpacing: 2.3, marginTop: 20 },
  page: { flexGrow: 1, backgroundColor: "#030405", padding: 24, paddingTop: 48, gap: 16, alignItems: "stretch" },
  brand: { color: "#B9C2CD", fontWeight: "700", letterSpacing: 2.4, fontSize: 11 },
  heading: { color: "#EEF2F7", fontSize: 28, fontWeight: "700", maxWidth: 640 },
  copy: { color: "#A3AEBC", fontSize: 14, lineHeight: 22, maxWidth: 640 },
  label: { color: "#E0E6ED", fontSize: 16, fontWeight: "600" },
  button: { padding: 16, borderWidth: 1, borderColor: "#687482", borderRadius: 14, backgroundColor: "#1C242E", maxWidth: 640 },
});
