import { useLocalSearchParams, useRouter } from 'expo-router';
import { GuardianConversation } from '@/components/staarwardd/guardian-conversation';

export default function Chat() {
  const params = useLocalSearchParams<{ portal?: string; draft?: string; voiceIntent?: string; workFocus?: string }>();
  const router = useRouter();
  return <GuardianConversation {...params} onClose={() => router.back()} />;
}
