import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen, toast } from '@/design/components';
import { ProfileForm } from '@/features/profile/ProfileForm';

export default function EditProfile() {
  const { t } = useTranslation();
  return (
    <Screen back eyebrow={t('settings.title')} title={t('settings.editProfile')}>
      <ProfileForm
        submitLabel={t('common.save')}
        onDone={() => {
          toast({ title: t('common.saved') });
          router.back();
        }}
      />
    </Screen>
  );
}
