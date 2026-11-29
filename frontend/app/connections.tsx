import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PortalConnections } from '@/components/staarwardd/portal-connections';

export default function Connections() {
  const { world: raw } = useLocalSearchParams<{ world: string }>();
  const router = useRouter();
  const world = typeof raw === 'string' ? raw : '';
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#080B10' }}>
    <PortalConnections world={world} onClose={() => router.back()} />
  </SafeAreaView>;
}
