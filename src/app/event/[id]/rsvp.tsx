import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { LinkComposer, TrackRow } from '@/components/tracks';
import { Button, EmptyState, ErrorText, Loading, Screen, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useEvent, useGuests, useRsvp } from '@/features/events';
import { addTracks, removeTracks, useTracks } from '@/features/tracks';
import { useT } from '@/lib/i18n';
import type { MusicLink } from '@/lib/music-links';
import type { EventTrack } from '@/lib/types';

import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

/** "I'm coming": the songs / playlists you'd like to hear. Friends come via the invite link, not as +1s. */
export default function RsvpScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const event = useEvent(id);
  const guests = useGuests(id);
  const tracks = useTracks(id);
  const t = useT();

  if (event.isPending || guests.isPending || tracks.isPending) return <Loading />;
  const mine = guests.data?.find((g) => g.user_id === me.id);
  if (!mine) return <EmptyState icon="lock-closed-outline" title={t('rsvp.notGuest')} />;
  if (event.data?.canceled_at) {
    return <EmptyState icon="close-circle-outline" title={t('cancel.banner')} body={event.data.cancel_reason ?? undefined} />;
  }

  return (
    <RsvpForm
      eventId={id}
      isHost={event.data?.host_id === me.id}
      guestsCanInvite={!!event.data?.guest_can_invite}
      musicRequests={event.data?.music_requests_enabled !== false}
      myTracks={(tracks.data ?? []).filter((tr) => tr.user_id === me.id)}
    />
  );
}

function RsvpForm({
  eventId,
  isHost,
  guestsCanInvite,
  musicRequests,
  myTracks,
}: {
  eventId: string;
  isHost: boolean;
  guestsCanInvite: boolean;
  /** Off: no songs section, and links already shared are left as they are. */
  musicRequests: boolean;
  myTracks: EventTrack[];
}) {
  const t = useT();
  const qc = useQueryClient();
  const rsvp = useRsvp(eventId);
  // Links already shared stay unless removed; new ones are saved with the answer.
  const [kept, setKept] = useState(myTracks);
  const [added, setAdded] = useState<MusicLink[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = kept.length + added.length;
  const addLink = (link: MusicLink) => {
    if (kept.some((k) => k.url === link.url) || added.some((a) => a.url === link.url)) return;
    setAdded((a) => [...a, link]);
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      // There's no "maybe" any more: answering means you're coming (an old "maybe" becomes "going").
      await rsvp.mutateAsync({ status: 'going' });
      if (musicRequests) {
        await removeTracks(myTracks.filter((m) => !kept.includes(m)).map((m) => m.id));
        await addTracks(eventId, added);
        qc.invalidateQueries({ queryKey: ['tracks', eventId] });
      }
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      footer={
        <>
          {error ? <ErrorText message={error} /> : null}
          <Button title={isHost ? t('common.save') : t('rsvp.coming')} loading={saving} onPress={submit} />
        </>
      }>
      {musicRequests ? (
        <Section title={t('tracks.yours')}>
          <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: -Spacing.two }}>
            {t('tracks.help')}
          </ThemedText>
          {total < 10 ? <LinkComposer onAdd={addLink} /> : null}
          {total ? (
            <View style={{ gap: Spacing.two }}>
              {kept.map((tr) => (
                <TrackRow key={tr.id} track={tr} showWho={false} onRemove={() => setKept((k) => k.filter((x) => x !== tr))} />
              ))}
              {added.map((l) => (
                <TrackRow
                  key={l.url}
                  track={{ ...l, title: null, thumbnail_url: null }}
                  showWho={false}
                  onRemove={() => setAdded((a) => a.filter((x) => x !== l))}
                />
              ))}
            </View>
          ) : null}
        </Section>
      ) : null}

      {guestsCanInvite && !isHost ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('rsvp.bringFriend')}
        </ThemedText>
      ) : null}
    </Screen>
  );
}
