import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { CancelPartyModal } from '@/components/cancel-party-modal';
import { EventForm } from '@/components/event-form';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useEvent, useSaveEvent } from '@/features/events';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const event = useEvent(id);
  const save = useSaveEvent();
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  if (event.isPending) return <Loading />;
  if (!event.data || event.data.host_id !== me.id) return <EmptyState icon="lock-closed-outline" title={t('eventForm.onlyHost')} />;
  if (event.data.canceled_at) return <EmptyState icon="close-circle-outline" title={t('cancel.banner')} body={event.data.cancel_reason ?? undefined} />;

  return (
    <Screen>
      <EventForm
        initial={event.data}
        submitLabel={t('eventForm.save')}
        busy={save.isPending}
        error={error}
        onSubmit={({ input }) =>
          save.mutate({ id, input }, { onSuccess: () => router.back(), onError: (e) => setError(errorMessage(e)) })
        }
      />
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
