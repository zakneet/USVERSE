import { Redirect } from 'expo-router';
import { useSession } from '@/features/session/store';

export default function OnboardingIndex() {
  const status = useSession((s) => s.status);
  return <Redirect href={status === 'needsProfile' ? '/(onboarding)/profile' : '/(onboarding)/pair'} />;
}
