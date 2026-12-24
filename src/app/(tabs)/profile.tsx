import { router } from 'expo-router';
import { View } from 'react-native';

import { useGuestGate } from '@/components/guest-upgrade';
import { ThemedText } from '@/components/themed-text';
import { MemoryGrid } from '@/components/memories';
import { Avatar, Button, GenreLine, IconButton, Row, Screen, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useMemories } from '@/features/memories';
import { useLayout } from '@/hooks/use-layout';
import { useT } from '@/lib/i18n';
import { useAuth, useMe } from '@/providers/auth-provider';

/** Me: who I am, my usual music, the parties I went to, and the gear to Settings. */
export default function ProfileScreen() {
  const t = useT();
  const me = useMe();
  const { isGuest } = useAuth();
  const { openUpgrade } = useGuestGate();
  const { wide } = useLayout();
  const memories = useMemories(me.id);

  return (
    <Screen
      header={{
        kicker: isGuest ? t('guest.badge') : `@${me.username}`,
        title: t('profile.title'),
        right: <IconButton outlined name="settings-outline" label={t('settings.title')} onPress={() => router.push('/settings')} />,
      }}
      wide
      refreshing={memories.isRefetching}
      onRefresh={() => memories.refetch()}>
      <Row gap={Spacing.three}>
        <Avatar uri={me.avatar_url} name={me.display_name} size={wide ? 128 : 76} />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type={wide ? 'title' : 'heading'} numberOfLines={1}>
            {me.display_name}
          </ThemedText>
          {me.home_city ? (
            <ThemedText type="mono" themeColor="textSecondary">
              {me.home_city.toUpperCase()}
            </ThemedText>
          ) : null}
          {me.bio ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={wide ? 4 : 2}>
              {me.bio}
            </ThemedText>
          ) : null}
        </View>
      </Row>
      {me.base_music?.genres?.length ? (
        <GenreLine genres={me.base_music.genres} />
      ) : null}
      {/* A guest's profile is just the name they typed; the full profile comes with an account. */}
      <Button
        title={isGuest ? t('guest.save') : t('profile.edit')}
        variant={isGuest ? 'primary' : 'secondary'}
        small
        style={wide ? { alignSelf: 'flex-start' } : undefined}
        onPress={isGuest ? () => openUpgrade('save') : () => router.push('/profile-edit')}
      />

      {isGuest ? null : (
        <Section title={t('memories.title', { n: memories.data?.length ?? 0 })}>
          <MemoryGrid memories={memories.data ?? []} canAdd columns={wide ? 5 : 3} />
        </Section>
      )}
    </Screen>
  );
}
