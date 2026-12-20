import { EventCard } from '@/components/cards';
import { EmptyState, Grid, Loading, QueryError, Screen } from '@/components/ui';
import { useArchivedEvents } from '@/features/events';
import { useT } from '@/lib/i18n';
import { useMe } from '@/providers/auth-provider';

/** Parties that are over (3 hours after they started), newest first. They still open as before. */
export default function ArchiveScreen() {
  const t = useT();
  const me = useMe();
  const events = useArchivedEvents();

  if (events.isPending) return <Loading />;
  if (events.error) return <QueryError error={events.error} onRetry={events.refetch} />;

  return (
    <Screen wide refreshing={events.isRefetching} onRefresh={events.refetch}>
      {events.data.length ? (
        <Grid minItemWidth={380} maxColumns={3}>
          {events.data.map(({ event, status }) => (
            <EventCard key={event.id} event={event} status={status} isHost={event.host_id === me.id} />
          ))}
        </Grid>
      ) : (
        <EmptyState icon="archive-outline" title={t('archive.emptyTitle')} body={t('archive.emptyBody')} />
      )}
    </Screen>
  );
}
