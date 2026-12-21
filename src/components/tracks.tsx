import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Platform, Pressable, Share, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, IconButton, Row, Section, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useSetEventFlag } from '@/features/events';
import { useRemoveTrack, useTracks } from '@/features/tracks';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT, type TKey } from '@/lib/i18n';
import { parseMusicLink, type MusicLink } from '@/lib/music-links';
import type { EventTrack } from '@/lib/types';

// Brand marks stay in brand colours; everything else follows the design.
const PLATFORM: Record<MusicLink['platform'], { icon: 'spotify' | 'youtube-play'; color: string; label: string }> = {
  spotify: { icon: 'spotify', color: '#1DB954', label: 'Spotify' },
  youtube: { icon: 'youtube-play', color: '#FF0033', label: 'YouTube' },
  youtube_music: { icon: 'youtube-play', color: '#FF0033', label: 'YouTube Music' },
};

const KIND: Record<MusicLink['kind'], TKey> = {
  track: 'tracks.kind.track',
  playlist: 'tracks.kind.playlist',
  album: 'tracks.kind.album',
  artist: 'tracks.kind.artist',
  video: 'tracks.kind.video',
  other: 'tracks.kind.other',
};

/** One shared link: cover, title, what it is and where, and who shared it. Tap opens Spotify / YouTube. */
export function TrackRow({
  track,
  showWho = true,
  onRemove,
}: {
  track: Pick<EventTrack, 'url' | 'platform' | 'kind' | 'title' | 'thumbnail_url' | 'profile'>;
  showWho?: boolean;
  onRemove?: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const p = PLATFORM[track.platform];
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => Linking.openURL(track.url)}
      style={({ pressed, hovered }) => [
        styles.row,
        { borderColor: theme.border, backgroundColor: hovered ? theme.backgroundSelected : theme.backgroundElement, opacity: pressed ? 0.75 : 1 },
      ]}>
      <View style={[styles.cover, { backgroundColor: theme.backgroundSelected }]}>
        {track.thumbnail_url ? (
          <Image source={{ uri: track.thumbnail_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <FontAwesome name={p.icon} size={24} color={p.color} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="bold" numberOfLines={2}>
          {track.title ?? `${t(KIND[track.kind])} ${p.label}`}
        </ThemedText>
        <Row gap={6}>
          <FontAwesome name={p.icon} size={13} color={p.color} />
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {t(KIND[track.kind]).toUpperCase()}
            {showWho && track.profile ? ` · ${track.profile.display_name}` : ''}
          </ThemedText>
        </Row>
      </View>
      {onRemove ? <IconButton name="close" label={t('common.remove')} color="textSecondary" size={20} onPress={onRemove} /> : null}
    </Pressable>
  );
}

/**
 * Paste a Spotify / YouTube link and add it to a list. Used on the RSVP sheet; the list is saved
 * together with the answer.
 */
export function LinkComposer({ onAdd, disabled }: { onAdd: (link: MusicLink) => void; disabled?: boolean }) {
  const t = useT();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const link = parseMusicLink(text);
    if (!link) return setError(t('tracks.invalid'));
    setError(null);
    setText('');
    onAdd(link);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <Row gap={Spacing.two} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <TextField
            placeholder={t('tracks.placeholder')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={text}
            onChangeText={(v) => {
              setText(v);
              setError(null);
            }}
            onSubmitEditing={add}
          />
        </View>
        <Button title={t('bring.add')} variant="secondary" disabled={disabled || !text.trim()} onPress={add} style={{ minHeight: 54 }} />
      </Row>
      {error ? <ErrorText message={error} /> : null}
    </View>
  );
}

/** The YouTube video id in a youtu.be / youtube.com / music.youtube.com song link, if any. */
function youTubeId(url: string) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2] || null;
    return u.searchParams.get('v');
  } catch {
    return null;
  }
}

/** Hands text to the user: clipboard on the web, the share sheet (which has Copy) on a phone. */
async function giveText(text: string, title: string) {
  if (Platform.OS === 'web') {
    await navigator.clipboard.writeText(text);
    return 'copied' as const;
  }
  await Share.share({ message: text, title });
  return 'shared' as const;
}

/** Saves the list as a text file (web) or shares it (phone). */
async function downloadList(text: string, name: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ message: text, title: name });
}

/**
 * For the host: turn the guests' links into music. YouTube songs play as one queue,
 * Spotify songs are copied so they can be pasted into a Spotify playlist (Ctrl+V on desktop),
 * and the whole list can be downloaded. Playlists / albums stay single links.
 */
function HostPlaylistTools({ tracks, partyTitle }: { tracks: EventTrack[]; partyTitle: string }) {
  const t = useT();
  const [done, setDone] = useState<string | null>(null);
  const ytIds = [...new Set(tracks.map((tr) => (tr.platform === 'spotify' ? null : youTubeId(tr.url))).filter(Boolean))] as string[];
  const spotifySongs = tracks.filter((tr) => tr.platform === 'spotify' && tr.kind === 'track');
  const singles = tracks.filter((tr) => tr.kind !== 'track' && tr.kind !== 'video');

  const listText = () =>
    [
      `${partyTitle} — ${t('tracks.title')}`,
      '',
      ...tracks.map((tr) => `${tr.title ?? PLATFORM[tr.platform].label}${tr.profile ? ` (${tr.profile.display_name})` : ''}\n${tr.url}`),
    ].join('\n');

  const flash = (msg: string) => {
    setDone(msg);
    setTimeout(() => setDone(null), 3000);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="label" themeColor="textSecondary">
        {t('tracks.hostTools')}
      </ThemedText>
      <Row style={{ flexWrap: 'wrap' }}>
        {ytIds.length ? (
          <Button
            small
            icon="play"
            title={ytIds.length === 1 ? t('tracks.playYouTube1') : t('tracks.playYouTube', { n: Math.min(ytIds.length, 50) })}
            // YouTube builds an unnamed queue from up to 50 video ids — no account needed.
            onPress={() => Linking.openURL(`https://www.youtube.com/watch_videos?video_ids=${ytIds.slice(0, 50).join(',')}`)}
          />
        ) : null}
        {spotifySongs.length ? (
          <Button
            small
            variant="secondary"
            icon="copy-outline"
            title={spotifySongs.length === 1 ? t('tracks.copySpotify1') : t('tracks.copySpotify', { n: spotifySongs.length })}
            onPress={async () => {
              const r = await giveText(spotifySongs.map((s) => s.url).join('\n'), partyTitle);
              if (r === 'copied') flash(t('tracks.copiedSpotify'));
            }}
          />
        ) : null}
        <Button
          small
          variant="ghost"
          icon="download-outline"
          title={t('tracks.download')}
          onPress={() => downloadList(listText(), `${partyTitle.replace(/[^\p{L}\p{N} -]+/gu, '').trim() || 'playlist'}.txt`)}
        />
      </Row>
      {done ? (
        <ThemedText type="small" themeColor="success">
          {done}
        </ThemedText>
      ) : spotifySongs.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('tracks.spotifyHow')}
        </ThemedText>
      ) : null}
      {singles.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          {singles.length === 1 ? t('tracks.singlesNote1') : t('tracks.singlesNote', { n: singles.length })}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** The party page's "Music for the night": everything guests shared, newest last. */
export function TracksSection({
  eventId,
  canShare,
  meId,
  isHost,
  partyTitle,
  requestsEnabled,
}: {
  eventId: string;
  canShare: boolean;
  meId: string;
  isHost: boolean;
  partyTitle: string;
  /** The host's "Guests can suggest songs" switch. */
  requestsEnabled: boolean;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const tracks = useTracks(eventId);
  const remove = useRemoveTrack(eventId);
  const setRequests = useSetEventFlag(eventId, 'music_requests_enabled');
  const list = tracks.data ?? [];
  const share = canShare && requestsEnabled;

  const confirmRemove = (track: EventTrack) => {
    const go = () => remove.mutate(track.id);
    if (Platform.OS === 'web') {
      if (window.confirm(t('tracks.removeConfirm'))) go();
      return;
    }
    Alert.alert(t('tracks.removeConfirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.remove'), style: 'destructive', onPress: go },
    ]);
  };

  // Off and nothing shared before: guests get no empty music section at all.
  if (!requestsEnabled && !isHost && !list.length && !tracks.isPending) return null;

  return (
    <Section
      title={list.length ? t('tracks.titleCount', { n: list.length }) : t('tracks.title')}
      action={
        share ? (
          <Button small variant="ghost" icon="add" title={t('tracks.share')} onPress={() => router.push(`/event/${eventId}/rsvp`)} />
        ) : null
      }>
      {isHost ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <ThemedText type="bold">{t('eventForm.musicRequests')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('eventForm.musicRequestsHelp')}
            </ThemedText>
          </View>
          <Switch
            value={requestsEnabled}
            disabled={setRequests.isPending}
            onValueChange={(v) => setRequests.mutate(v)}
            trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
            thumbColor={theme.text}
          />
        </Row>
      ) : !requestsEnabled ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('tracks.off')}
        </ThemedText>
      ) : null}
      {setRequests.error ? <ErrorText message={errorMessage(setRequests.error)} /> : null}
      {tracks.error ? (
        <ErrorText message={errorMessage(tracks.error)} />
      ) : list.length ? (
        <View style={{ gap: Spacing.two }}>
          {isHost ? <HostPlaylistTools tracks={list} partyTitle={partyTitle} /> : null}
          {list.map((tr) => (
            <TrackRow
              key={tr.id}
              track={tr}
              onRemove={tr.user_id === meId || isHost ? () => confirmRemove(tr) : undefined}
            />
          ))}
        </View>
      ) : (
        <View style={[styles.empty, { borderColor: theme.border }]}>
          <Row gap={Spacing.two}>
            <FontAwesome name="spotify" size={18} color={PLATFORM.spotify.color} />
            <FontAwesome name="youtube-play" size={18} color={PLATFORM.youtube.color} />
          </Row>
          <ThemedText type="small" themeColor="textSecondary">
            {!requestsEnabled ? t('tracks.off') : share ? t('tracks.emptyCanShare') : t('tracks.empty')}
          </ThemedText>
        </View>
      )}
    </Section>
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
    cover: { width: 52, height: 52, borderRadius: Radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  });
