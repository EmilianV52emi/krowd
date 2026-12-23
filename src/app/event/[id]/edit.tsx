import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { CancelPartyModal } from '@/components/cancel-party-modal';
import { EventForm } from '@/components/event-form';
import { OfficialEventForm } from '@/components/official-event-form';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useCanManage } from '@/features/cohosts';
import { useEvent, useSaveEvent, type EventInput } from '@/features/events';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';

export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const event = useEvent(id);
  const save = useSaveEvent();
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const access = useCanManage(event.data);

  if (event.isPending || access.loading) return <Loading />;
  // The host or a co-host (parties only).
  if (!event.data || !access.canManage) return <EmptyState icon="lock-closed-outline" title={t('eventForm.onlyHost')} />;
  const submit = (input: EventInput) =>
    save.mutate({ id, input }, { onSuccess: () => router.back(), onError: (e) => setError(errorMessage(e)) });

  if (event.data.canceled_at) return <EmptyState icon="close-circle-outline" title={t('cancel.banner')} body={event.data.cancel_reason ?? undefined} />;

  return (
    <Screen>
      {event.data.event_kind === 'official_event' ? (
        <OfficialEventForm initial={event.data} submitLabel={t('eventForm.save')} busy={save.isPending} error={error} onSubmit={submit} />
      ) : (
        <EventForm
          initial={event.data}
          submitLabel={t('eventForm.save')}
          busy={save.isPending}
          error={error}
          onSubmit={({ input }) => submit(input)}
        />
      )}
      <Button title={t('cancel.confirm')} variant="danger" icon="close-circle-outline" onPress={() => setCancelOpen(true)} />
      <CancelPartyModal
        eventId={id}
        visible={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onCanceled={() => {
          setCancelOpen(false);
          // Back to the party page, which now shows the "cancelled" banner.
          router.back();
        }}
      />
    </Screen>
  );
}
