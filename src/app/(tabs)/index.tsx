import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { DeletePartySheet } from '@/components/cancel-party-modal';
import { EventCard, OutingTicket } from '@/components/cards';
import { useGuestGate } from '@/components/guest-upgrade';
import { NotificationsBell } from '@/components/notifications-drawer';
import { RecommendedRail } from '@/components/recommended';
import { Button, EmptyState, ErrorText, Grid, Loading, QueryError, Screen, Section } from '@/components/ui';
import { useLeaveEvent, useMyEvents, useMyEventsRealtime } from '@/features/events';
import { useInFlight } from '@/hooks/use-in-flight';
import { useLayout } from '@/hooks/use-layout';
import { errorMessage } from '@/lib/errors';
import { useFeedOutings } from '@/features/outings';
import { todayKicker } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useMe } from '@/providers/auth-provider';

/** Home: recommended official events, invitations, and everything I'm going to or hosting. */
export default function HomeScreen() {
  const t = useT();
  const me = useMe();
  const events = useMyEvents();
  useMyEventsRealtime(me.id);
  const outings = useFeedOutings();
  const leave = useLeaveEvent();
  const once = useInFlight();
  const qc = useQueryClient();
  const { wide } = useLayout();
  const { requireAccount } = useGuestGate();
  const [deleting, setDeleting] = useState<string | null>(null);

  /** The X on a cancelled ticket: the host deletes it for good, a guest just drops it from their list. */
  const removeCanceled = (eventId: string, isHost: boolean) =>
    isHost ? setDeleting(eventId) : once(eventId, (done) => leave.mutate(eventId, { onSettled: done }));

  if (events.isPending) return <Loading />;
  if (events.error) return <QueryError error={events.error} onRetry={events.refetch} />;

  const invites = events.data.filter((e) => e.status === 'invited');
  const upcoming = events.data.filter((e) => e.status === 'going' || e.status === 'maybe');
  // My nights out and the friends' ones I joined are plans too: they sit with the parties as tickets.
  // Friends going out show up in the bell ("X is going out"), not as a section here.
  const myOutings = (outings.data ?? []).filter((o) => o.author_id === me.id || o.joined_by_me);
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
      header={{ brand: !wide, kicker: todayKicker(), title: t('home.hello'), italic: me.display_name.split(' ')[0], right: <NotificationsBell /> }}
      wide
      refreshing={events.isRefetching || outings.isRefetching}
      onRefresh={refresh}>
      {/* Official events from verified organizers (clubs, festivals); hidden when there are none. */}
      <RecommendedRail />

      {invites.length > 0 ? (
        <Section title={t('home.invitations', { n: invites.length })}>
          <Grid minItemWidth={320} maxColumns={2} gap={16} equalHeight>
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
          <Grid minItemWidth={320} maxColumns={2} gap={16} equalHeight>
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
            action={<Button small title={t('home.discover')} variant="secondary" onPress={() => requireAccount(() => router.push('/discover'))} />}
          />
        )}
      </Section>
    </Screen>
  );
}
