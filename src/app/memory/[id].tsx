import { Stack, router, useLocalSearchParams } from 'expo-router';

import { MemoryPost } from '@/components/memories';
import { Button, EmptyState, IconButton, Loading, Screen } from '@/components/ui';
import { useProfile } from '@/features/friends';
import { useMemory } from '@/features/memories';
import { useT } from '@/lib/i18n';
import { useMe } from '@/providers/auth-provider';

/** One "I was there" post at full size. */
export default function MemoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const memory = useMemory(id);
  const mine = memory.data?.user_id === me.id;
  const author = useProfile(memory.data && !mine ? memory.data.user_id : undefined);

  if (memory.isPending) return <Loading />;
  if (!memory.data) {
    return (
      <Screen>
        <EmptyState icon="lock-closed-outline" title={t('memories.notFound')} />
      </Screen>
    );
  }
  const m = memory.data;
  const person = mine ? me : author.data;

  return (
    <Screen style={{ maxWidth: 560 }}>
      <Stack.Screen
        options={{
          headerRight: mine
            ? () => (
                <IconButton
                  name="create-outline"
                  label={t('memories.edit')}
                  onPress={() => router.push({ pathname: '/memory/edit', params: { id: m.id } })}
                />
              )
            : undefined,
        }}
      />
      {person ? <MemoryPost memory={m} author={person} /> : <Loading />}
      {m.event_id ? (
        <Button
          small
          variant="secondary"
          icon="ticket-outline"
          title={t('memories.openParty')}
          style={{ alignSelf: 'flex-start' }}
          onPress={() => router.push(`/event/${m.event_id}`)}
        />
      ) : null}
    </Screen>
  );
}
