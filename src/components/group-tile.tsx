import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import type { FriendGroup, FriendGroupColor } from '@/lib/types';

/** Flat "playlist cover" colours — the same in light and dark mode. */
export const GROUP_FILL: Record<FriendGroupColor, string> = {
  amber: '#E9A23B',
  rose: '#D98F84',
  sage: '#8FBF9F',
  cream: '#F1E9DA',
};
const INK = '#0E1120';
const SIZE = 136;

/** A friend group drawn like a playlist cover: flat colour, serif name, member count. */
export function GroupTile({ group }: { group: FriendGroup }) {
  const styles = useDesignStyles(makeStyles);
  const fonts = useThemeFonts();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
      style={({ pressed }) => [styles.tile, { backgroundColor: GROUP_FILL[group.color], opacity: pressed ? 0.8 : 1 }]}>
      <ThemedText type="label" style={{ color: INK, opacity: 0.6, fontSize: 10 }}>
        {t('groups.count', { n: group.member_ids.length })}
      </ThemedText>
      <ThemedText numberOfLines={3} style={{ color: INK, fontFamily: fonts.display, fontSize: 26, lineHeight: 28 }}>
        {group.name}
      </ThemedText>
    </Pressable>
  );
}

export function NewGroupTile() {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/group/[id]', params: { id: 'new' } })}
      style={({ pressed }) => [styles.tile, styles.newTile, { borderColor: theme.perforation, opacity: pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one }}>
        <Icon name="add" size={28} color="primary" />
        <ThemedText type="small" themeColor="textSecondary">
          {t('groups.new')}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    tile: {
      width: SIZE,
      height: SIZE,
      borderRadius: Radius.md,
      padding: Spacing.three,
      justifyContent: 'space-between',
    },
    newTile: { borderWidth: 1.5, borderStyle: 'dashed', padding: 0 },
  });
