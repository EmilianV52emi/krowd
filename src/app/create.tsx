import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { EventForm, type EventFormResult } from '@/components/event-form';
import { OutingForm } from '@/components/outing-form';
import { Screen, Segmented } from '@/components/ui';
import { useSaveEvent } from '@/features/events';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';

/** One sheet for both "plan a party" and "I'm going out". */
export default function CreateScreen() {
  const t = useT();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'party' | 'outing'>(params.mode === 'outing' ? 'outing' : 'party');

  return (
    <Screen>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'party', label: t('create.party') },
          { value: 'outing', label: t('create.outing') },
        ]}
      />
      {mode === 'party' ? <NewParty /> : <OutingForm onCreated={(id) => openAfterCreate(`/outing/${id}`)} />}
    </Screen>
  );
}

function openAfterCreate(href: `/outing/${string}` | `/event/${string}` | `/event/${string}/invite`) {
  router.dismiss();
  router.push(href);
}

function NewParty() {
  const t = useT();
  const save = useSaveEvent();
  const [error, setError] = useState<string | null>(null);

  const submit = ({ input, categories }: EventFormResult) => {
    setError(null);
    save.mutate(
      { input },
      {
        onSuccess: async (event) => {
          if (categories.length) {
            await supabase
              .from('potluck_items')
              .insert(categories.map((c, i) => ({ ...c, event_id: event.id, sort: i })));
          }
          // Public parties are found on Discover; private ones need invites first.
          openAfterCreate(event.visibility === 'public' ? `/event/${event.id}` : `/event/${event.id}/invite`);
        },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  return <EventForm submitLabel={t('eventForm.create')} busy={save.isPending} error={error} onSubmit={submit} />;
}
