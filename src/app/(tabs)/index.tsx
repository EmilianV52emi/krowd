import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { DeletePartySheet } from '@/components/cancel-party-modal';
import { EventCard, OutingCardView, OutingTicket } from '@/components/cards';
import { NotificationsBell } from '@/components/notifications-drawer';
import { RecommendedRail } from '@/components/recommended';
import { Button, EmptyState, ErrorText, Grid, Loading, QueryError, Screen, Section } from '@/components/ui';
import { useLeaveEvent, useMyEvents, useMyEventsRealtime } from '@/features/events';
import { useInFlight } from '@/hooks/use-in-flight';
import { errorMessage } from '@/lib/errors';
import { useFeedOutings } from '@/features/outings';
import { todayKicker } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useMe } from '@/providers/auth-provider';

/** Home: recommended official events, invitations, everything I'm going to or hosting, and who's out tonight. */
export default function HomeScreen() {
  const t = useT();
  const me = useMe();
  const events = useMyEvents();
  useMyEventsRealtime(me.id);
  const outings = useFeedOutings();
  const leave = useLeaveEvent();
  const once = useInFlight();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState<string | null>(null);

  /** The X on a cancelled ticket: the host deletes it for good, a guest just drops it from their list. */
  const removeCanceled = (eventId: string, isHost: boolean) =>
    isHost ? setDeleting(eventId) : once(eventId, (done) => leave.mutate(eventId, { onSettled: done }));

  if (events.isPending) return <Loading />;
  if (events.error) return <QueryError error={events.error} onRetry={events.refetch} />;

  const invites = events.data.filter((e) => e.status === 'invited');
  const upcoming = events.data.filter((e) => e.status === 'going' || e.status === 'maybe');
  // My nights out and the friends' ones I joined are plans too: they sit with the parties as tickets.
  const allOutings = outings.data ?? [];
  const myOutings = allOutings.filter((o) => o.author_id === me.id || o.joined_by_me);
  const friendOutings = allOutings.filter((o) => o.author_id !== me.id && !o.joined_by_me).slice(0, 6);
  const plans = [
    ...upcoming.map((e) => ({ kind: 'event' as const, at: e.event.starts_at, e })),
    ...myOutings.map((o) => ({ kind: 'outing' as const, at: o.starts_at, o })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const refresh = () => {
    events.refetch();
    outings.refetch();
    qc.invalidateQueries({ queryKey: ['recommended-events'] });
  };

  return (
    <Screen
      header={{ brand: true, kicker: todayKicker(), title: t('home.hello'), italic: me.display_name.split(' ')[0], right: <NotificationsBell /> }}
      wide
      refreshing={events.isRefetching || outings.isRefetching}
      onRefresh={refresh}>
      {/* Official events from verified organizers (clubs, festivals); hidden when there are none. */}
      <RecommendedRail />

      {invites.length > 0 ? (
        <Section title={t('home.invitations', { n: invites.length })}>
          <Grid minItemWidth={380} maxColumns={3}>
            {invites.map(({ event, status }) => (
              <EventCard key={event.id} event={event} status={status} isHost={false} onRemove={() => removeCanceled(event.id, false)} />
            ))}
          </Grid>
        </Section>
      ) : null}

      {leave.error ? <ErrorText message={errorMessage(leave.error)} /> : null}
      {deleting ? (
        <DeletePartySheet eventId={deleting} visible onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />
      ) : null}

      <Section
        title={t('home.upcoming')}
        action={<Button small variant="ghost" icon="archive-outline" title={t('archive.title')} onPress={() => router.push('/archive')} />}>
        {plans.length ? (
          <Grid minItemWidth={380} maxColumns={3}>
            {plans.map((p) =>
              p.kind === 'event' ? (
                <EventCard
                  key={`e-${p.e.event.id}`}
                  event={p.e.event}
                  status={p.e.status}
                  isHost={p.e.event.host_id === me.id}
                  onRemove={() => removeCanceled(p.e.event.id, p.e.event.host_id === me.id)}
                />
              ) : (
                <OutingTicket key={`o-${p.o.id}`} outing={p.o} isMine={p.o.author_id === me.id} />
              ),
            )}
          </Grid>
        ) : (
          <EmptyState
            icon="sparkles-outline"
            title={t('home.emptyTitle')}
            body={t('home.emptyBody')}
            action={<Button small title={t('home.discover')} variant="secondary" onPress={() => router.push('/discover')} />}
          />
        )}
      </Section>

      <Section title={t('home.friendsOut')}>
        {friendOutings.length ? (
          <Grid minItemWidth={380} maxColumns={3} gap={14}>
            {friendOutings.map((o) => (
              <OutingCardView key={o.id} outing={o} />
            ))}
          </Grid>
        ) : (
          <EmptyState icon="moon-outline" title={t('home.quietTitle')} body={t('home.quietBody')} />
        )}
      </Section>
    </Screen>
  );
}
