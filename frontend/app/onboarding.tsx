import { glow } from "@/lib/staarwardd/shadow";
import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/auth';
import { PORTAL_IDS, portalMeta } from '@/src/theme';
import { companionForSetup } from '@/src/onboarding-companion';

const AUTONOMY = [
  { id: 'suggest', name: 'SUGGEST', desc: 'Guardian recommends. You act.' },
  { id: 'assist', name: 'ASSIST', desc: 'Guardian prepares. Asks first.' },
  { id: 'proactive', name: 'PROACTIVE', desc: 'Guardian initiates low-risk routines.' },
];

export default function Onboarding() {
  const router = useRouter();
  const { patchProfile, user } = useAuth();
  const [step, setStep] = useState(0);
  const [portals, setPortals] = useState<string[]>([...PORTAL_IDS]);
  const [autonomy, setAutonomy] = useState<'suggest'|'assist'|'proactive'>('assist');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const next = async () => {
    if (step === 2) {
      if (saving) return;
      setSaving(true); setError('');
      try {
        await patchProfile({ portals_enabled: portals, autonomy, companion: companionForSetup(user?.companion, user?.onboarding_complete), onboarding_complete: true });
        router.replace('/hub');
      } catch (e) { setError(e instanceof Error ? e.message : 'Setup could not be saved. Please try again.'); }
      finally { setSaving(false); }
      return;
    }
    setStep(step + 1);
  };

  return (
    <SafeAreaView style={styles.root} testID="onboarding-root">
      <ScrollView contentContainerStyle={{ padding: 24, flexGrow: 1 }}>
        <Text style={styles.kicker}>STAAR HUB · SETUP {step + 1} / 3</Text>
        {step === 0 && (
          <View>
            <Text style={styles.h}>Welcome.</Text>
            <Text style={styles.p}>Your Guardian is about to meet the parts of your life. Only what you allow.</Text>
          </View>
        )}
        {step === 1 && (
          <View>
            <Text style={styles.h}>Which portals should your Guardian understand?</Text>
            <View style={styles.grid}>
              {PORTAL_IDS.map((p) => {
                const on = portals.includes(p);
                const meta = portalMeta[p];
                return (
                  <Pressable
          accessibilityRole="button"
                    key={p}
                    testID={`portal-toggle-${p}`}
                    onPress={() => setPortals((cur) => (on ? cur.filter((x) => x !== p) : [...cur, p]))}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{meta.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        {step === 2 && (
          <View>
            <Text style={styles.h}>How proactive should your Guardian be?</Text>
            {AUTONOMY.map((a) => (
              <Pressable
          accessibilityRole="button"
                key={a.id}
                testID={`autonomy-${a.id}`}
                onPress={() => setAutonomy(a.id as any)}
                    style={[styles.card, autonomy === a.id && styles.cardOn]}
              >
                <Text style={[styles.cardTitle, autonomy === a.id && { color: '#DDE3EA' }]}>{a.name}</Text>
                <Text style={[styles.cardDesc, autonomy === a.id && { color: '#D1D5DB' }]}>{a.desc}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
      {error ? <Text accessibilityRole="alert" style={[styles.p, { paddingHorizontal: 24 }]}>{error}</Text> : null}

      <Pressable accessibilityRole="button" disabled={saving} style={styles.cta} onPress={next} testID="onboarding-next-btn">
        <Text style={styles.ctaText}>{saving ? 'SAVING' : step === 2 ? 'ENTER HUB' : 'CONTINUE'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A0B0E' },
  kicker: { letterSpacing: 3, fontSize: 11, color: '#DDE3EA', fontWeight: '800' },
  h: { fontSize: 26, fontWeight: '800', color: '#FFFFFF', marginTop: 12, marginBottom: 12, letterSpacing: 0.4 },
  p: { fontSize: 15, color: '#D1D5DB', opacity: 0.85, lineHeight: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  chip: {
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: '#15171D',
  },
  chipOn: { backgroundColor: '#DDE3EA', borderColor: '#DDE3EA' },
  chipText: { color: '#F3F4F6', fontWeight: '600' },
  chipTextOn: { color: '#000000' },
  card: {
    marginTop: 12, padding: 18, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#15171D',
  },
  cardOn: { backgroundColor: '#202329', borderColor: 'rgba(220,225,233,0.6)' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', letterSpacing: 2 },
  cardDesc: { fontSize: 13, color: '#9CA3AF', marginTop: 4 },
  cta: {
    marginHorizontal: 24, marginBottom: 32, backgroundColor: '#DDE3EA', paddingVertical: 18, borderRadius: 999,
    alignItems: 'center', ...glow('#DDE3EA', 18, 0.45), elevation: 8,
  },
  ctaText: { color: '#000000', fontWeight: '800', letterSpacing: 3 },
});
