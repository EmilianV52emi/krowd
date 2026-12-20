import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { EventForm } from '@/components/event-form';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useDeleteEvent, useEvent, useSaveEvent } from '@/features/events';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const event = useEvent(id);
  const save = useSaveEvent();
  const del = useDeleteEvent();
  const [error, setError] = useState<string | null>(null);

  if (event.isPending) return <Loading />;
  if (!event.data || event.data.host_id !== me.id) return <EmptyState icon="lock-closed-outline" title={t('eventForm.onlyHost')} />;

  const confirmDelete = () =>
    Alert.alert(t('eventForm.deleteConfirm'), t('eventForm.deleteBody'), [
      { text: t('eventForm.keep'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          del.mutate(id, {
            onSuccess: () => {
              router.dismissAll();
              router.replace('/');
            },
            onError: (e) => Alert.alert(t('common.error'), errorMessage(e)),
          }),
      },
    ]);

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
      <Button title={t('eventForm.delete')} variant="danger" icon="trash-outline" loading={del.isPending} onPress={confirmDelete} />
    </Screen>
  );
}
