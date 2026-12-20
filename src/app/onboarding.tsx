import { router } from 'expo-router';

import { ProfileForm } from '@/components/profile-form';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/providers/auth-provider';

export default function OnboardingScreen() {
  const t = useT();
  const { userId, signOut } = useAuth();
  if (!userId) return null;
  return (
    <Screen header={{ kicker: t('onboarding.kicker'), title: t('onboarding.title') }}>
      <ThemedText themeColor="textSecondary">{t('onboarding.intro')}</ThemedText>
      {/* Saving the profile flips the route guard to the main tabs; the replace makes sure we land there. */}
      <ProfileForm userId={userId} submitLabel={t('onboarding.submit')} onSaved={() => router.replace('/')} />
      <Button title={t('common.signOut')} variant="ghost" onPress={signOut} />
    </Screen>
  );
}
