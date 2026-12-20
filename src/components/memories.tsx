import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, Card, Icon, Row } from '@/components/ui';
import { activeDesign, Designs, Radius, Spacing } from '@/constants/theme';
import { useMyMemoryFor } from '@/features/memories';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { ticketDate, ticketLine } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { Memory } from '@/lib/types';

const CREAM = '#F1E9DA';

/** No photo and no banner: a typographic poster in the ticket style. */
function Poster({ memory, big }: { memory: Memory; big?: boolean }) {
  const styles = useDesignStyles(makeStyles);
  const fonts = useThemeFonts();
  const theme = useTheme();
  const d = ticketDate(memory.starts_at);
  return (
    <View style={[styles.poster, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="label" themeColor="primary" style={!big && { fontSize: 9, letterSpacing: 1 }}>
        {d.day} {d.month}
      </ThemedText>
      <ThemedText
        numberOfLines={big ? 4 : 3}
        style={{ fontFamily: fonts.display, fontSize: big ? 44 : 17, lineHeight: big ? 46 : 19, textAlign: 'center' }}>
        {memory.title}
      </ThemedText>
    </View>
  );
}

/** The photo (yours, else the party's banner), or the poster. Grid tiles put the date on the photo. */
function Picture({ memory, big, datePill }: { memory: Memory; big?: boolean; datePill?: boolean }) {
  const styles = useDesignStyles(makeStyles);
  const [broken, setBroken] = useState(false);
  const uri = memory.photo_url ?? memory.banner_url;
  if (!uri || broken) return <Poster memory={memory} big={big} />;
  const d = ticketDate(memory.starts_at);
  return (
    <>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setBroken(true)} />
      {datePill ? (
        <View style={styles.datePill} pointerEvents="none">
          <ThemedText type="mono" style={{ color: CREAM, fontSize: 10 }}>
            {d.day} {d.month}
          </ThemedText>
        </View>
      ) : null}
    </>
  );
}

/** The profile grid: square tiles, three a row on a phone, like Instagram. Your own grid starts with "+". */
export function MemoryGrid({ memories, canAdd, columns = 3 }: { memories: Memory[]; canAdd?: boolean; columns?: number }) {
  const styles = useDesignStyles(makeStyles);
  const cell = { width: `${100 / columns}%` as const, aspectRatio: 1, padding: 2 };
  const solidAdd = Designs[activeDesign()].shape.solidAddTiles;
  const t = useT();
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {canAdd ? (
        <View style={cell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('memories.add')}
            onPress={() => router.push('/memory/pick')}
            style={({ pressed, hovered }) => [
              styles.tile,
              styles.addTile,
              solidAdd
                ? { borderStyle: 'solid', borderColor: theme.primaryFill, backgroundColor: theme.primaryFill, opacity: pressed || hovered ? 0.85 : 1 }
                : { borderColor: theme.border, backgroundColor: hovered ? theme.backgroundElement : 'transparent', opacity: pressed ? 0.7 : 1 },
            ]}>
            <Icon name="add" size={28} color={solidAdd ? 'onPrimary' : 'primary'} />
            <ThemedText type="label" themeColor={solidAdd ? 'onPrimary' : 'primary'} style={{ textAlign: 'center' }}>
              {t('memories.wasThere')}
            </ThemedText>
          </Pressable>
        </View>
      ) : null}
      {memories.map((m) => (
        <View key={m.id} style={cell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.title}
            onPress={() => router.push({ pathname: '/memory/[id]', params: { id: m.id } })}
            style={({ pressed }) => [styles.tile, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 }]}>
            <Picture memory={m} datePill />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** One post at full size: who, the picture, which party and when, the caption. */
export function MemoryPost({
  memory,
  author,
  right,
}: {
  memory: Memory;
  author: { display_name: string; avatar_url: string | null; username: string };
  right?: ReactNode;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.three }}>
      <Row gap={10}>
        <Avatar uri={author.avatar_url} name={author.display_name} size={36} />
        <View style={{ flex: 1 }}>
          <ThemedText type="bold" numberOfLines={1}>
            {author.display_name}
          </ThemedText>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1}>
            @{author.username}
          </ThemedText>
        </View>
        {right}
      </Row>

      <View style={[styles.big, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        <Picture memory={memory} big />
      </View>

      <View style={{ gap: Spacing.two }}>
        <ThemedText type="label" themeColor="primary">
          {ticketLine(memory.starts_at)}
          {memory.place_name ? ` · ${memory.place_name}` : ''}
        </ThemedText>
        <ThemedText type="title">
          <ThemedText type="title" italic themeColor="textSecondary">
            {t('memories.wasAt')}{' '}
          </ThemedText>
          {memory.title}
        </ThemedText>
        <Row gap={Spacing.one}>
          <Icon name="checkmark-circle" size={16} color="success" />
          <ThemedText type="small" themeColor="success">
            {t('memories.onTheList')}
          </ThemedText>
        </Row>
        {memory.caption ? <ThemedText>{memory.caption}</ThemedText> : null}
      </View>
    </View>
  );
}

/** On a party you went to, once it has started: put it on your profile (or open your post). */
export function WasThereCard({ eventId }: { eventId: string }) {
  const t = useT();
  const mine = useMyMemoryFor(eventId);
  if (mine.isPending || mine.error) return null;
  const post = mine.data;
  return (
    <Card style={{ gap: Spacing.three }}>
      <Row gap={Spacing.three}>
        <Icon name={post ? 'checkmark-circle' : 'ticket-outline'} size={26} color={post ? 'success' : 'primary'} />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="heading">{post ? t('memories.onProfile') : t('memories.wereYouThere')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {post ? t('memories.onProfileBody') : t('memories.wereYouThereBody')}
          </ThemedText>
        </View>
      </Row>
      <Button
        small
        variant={post ? 'secondary' : 'primary'}
        icon={post ? undefined : 'camera-outline'}
        title={post ? t('memories.seePost') : t('memories.wasThereCta')}
        style={{ alignSelf: 'flex-start' }}
        onPress={() =>
          post ? router.push({ pathname: '/memory/[id]', params: { id: post.id } }) : router.push({ pathname: '/memory/edit', params: { eventId } })
        }
      />
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 },
    tile: { flex: 1, borderRadius: Radius.sm, overflow: 'hidden' },
    addTile: { borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: Spacing.one, padding: Spacing.two },
    poster: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one, padding: Spacing.two },
    datePill: {
      position: 'absolute',
      left: 6,
      bottom: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: Radius.pill,
      backgroundColor: 'rgba(14, 17, 32, 0.7)',
    },
    big: { aspectRatio: 4 / 5, borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
  });
