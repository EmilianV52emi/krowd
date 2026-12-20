import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { EmptyState, Icon, Loading, QueryError, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { usePostableParties } from '@/features/memories';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { ticketLine } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Which party were you at? Only past parties you'd said "going" to are listed. */
export default function PickPartyScreen() {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const parties = usePostableParties();

  if (parties.isPending) return <Loading />;
  if (parties.error) return <QueryError error={parties.error} onRetry={parties.refetch} />;

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">{t('memories.pickHelp')}</ThemedText>
      {parties.data.length ? (
        <View style={{ gap: Spacing.two }}>
          {parties.data.map((e) => {
            const banner = e.cover_url ?? e.place_photo_url;
            return (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                onPress={() => router.replace({ pathname: '/memory/edit', params: { eventId: e.id } })}
                style={({ pressed, hovered }) => [
                  styles.row,
                  {
                    borderColor: theme.border,
                    backgroundColor: hovered ? theme.backgroundSelected : theme.backgroundElement,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}>
                <View style={[styles.thumb, { backgroundColor: theme.backgroundSelected }]}>
                  {banner ? (
                    <Image source={{ uri: banner }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Icon name="ticket-outline" color="primary" />
                  )}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText type="heading" numberOfLines={1}>
                    {e.title}
                  </ThemedText>
                  <ThemedText type="mono" themeColor="textSecondary">
                    {ticketLine(e.starts_at)}
                  </ThemedText>
                </View>
                <Icon name="chevron-forward" color="textSecondary" />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <EmptyState icon="ticket-outline" title={t('memories.noneTitle')} body={t('memories.noneBody')} />
      )}
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.three,
      padding: Spacing.two,
      paddingRight: Spacing.three,
      borderWidth: 1,
      borderRadius: Radius.lg,
    },
    thumb: { width: 56, height: 70, borderRadius: Radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  });
