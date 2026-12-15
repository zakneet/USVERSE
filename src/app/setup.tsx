import { useTranslation } from 'react-i18next';
import { Button, EmptyState, Screen, Surface, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { useSession } from '@/features/session/store';

/** Shown only when the build has no backend configuration or loading the account failed. */
export default function Setup() {
  const { t } = useTranslation();
  const status = useSession((s) => s.status);
  const error = useSession((s) => s.error);
  const reload = useSession((s) => s.reload);
  const signOut = useSession((s) => s.signOut);
  if (status === 'error') {
    return (
      <Screen>
        <EmptyState title={t('setup.errorTitle')} body={t('setup.errorBody')} action={t('common.retry')} onAction={reload} />
        {error ? (
          <Text variant="caption" tone="subtle" align="center">
            {error}
          </Text>
        ) : null}
        <Button label={t('settings.signOut')} variant="ghost" onPress={signOut} />
      </Screen>
    );
  }
  return (
    <Screen title={t('setup.title')} eyebrow={t('brand.name')}>
      <Surface style={{ gap: space[3] }}>
        <Text>{t('setup.body')}</Text>
        <Text variant="caption" tone="muted">
          EXPO_PUBLIC_SUPABASE_URL · EXPO_PUBLIC_SUPABASE_ANON_KEY
        </Text>
      </Surface>
    </Screen>
  );
}
