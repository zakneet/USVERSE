import { useTranslation } from 'react-i18next';
import { Screen, Text } from '@/design/components';
import { ProfileForm } from '@/features/profile/ProfileForm';

export default function OnboardingProfile() {
  const { t } = useTranslation();
  return (
    <Screen eyebrow={t('onboarding.step', { n: 1, total: 2 })} title={t('onboarding.profileTitle')}>
      <Text tone="muted">{t('onboarding.profileBody')}</Text>
      <ProfileForm submitLabel={t('common.continue')} />
    </Screen>
  );
}
