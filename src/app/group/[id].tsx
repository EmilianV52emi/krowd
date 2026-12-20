import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { FriendPicker } from '@/components/friend-picker';
import { GROUP_FILL } from '@/components/group-tile';
import { Button, EmptyState, ErrorText, FieldLabel, IconButton, Loading, Row, Screen, Section, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { GROUP_COLORS, useCreateGroup, useDeleteGroup, useFriendGroups, useSetGroupMembers, useUpdateGroup } from '@/features/groups';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import type { FriendGroup, FriendGroupColor } from '@/lib/types';
import { errorMessage } from '@/lib/errors';

/** Create (`/group/new`) or edit a friend group: name, colour, members. */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const groups = useFriendGroups();

  if (id === 'new') return <GroupForm />;
  if (groups.isPending) return <Loading />;
  const group = groups.data?.find((g) => g.id === id);
  if (!group) {
    return (
      <Screen>
        <EmptyState icon="albums-outline" title={t('groups.notFound')} />
      </Screen>
    );
  }
  return <GroupForm group={group} />;
}

function GroupForm({ group }: { group?: FriendGroup }) {
  const t = useT();
  const theme = useTheme();
  const create = useCreateGroup();
  const update = useUpdateGroup(group?.id ?? '');
  const setMembers = useSetGroupMembers(group?.id ?? '');
  const del = useDeleteGroup();
  const [name, setName] = useState(group?.name ?? '');
  const [color, setColor] = useState<FriendGroupColor>(group?.color ?? 'amber');
  const [members, setMembersState] = useState<string[]>(group?.member_ids ?? []);
  const [error, setError] = useState<string | null>(null);
  const busy = create.isPending || update.isPending || setMembers.isPending;

  const save = async () => {
    setError(null);
    try {
      if (!group) {
        await create.mutateAsync({ name: name.trim(), color, memberIds: members });
      } else {
        if (name.trim() !== group.name || color !== group.color) await update.mutateAsync({ name: name.trim(), color });
        await setMembers.mutateAsync({ before: group.member_ids, after: members });
      }
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'common.error'));
    }
  };

  const confirmDelete = () =>
    group &&
    Alert.alert(t('groups.deleteConfirm', { name: group.name }), t('groups.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.remove'), style: 'destructive', onPress: () => del.mutate(group.id, { onSuccess: () => router.back() }) },
    ]);

  return (
    <Screen
      footer={
        <>
          {error ? <ErrorText message={error} /> : null}
          <Button
            title={group ? t('groups.save') : t('groups.create', { n: members.length })}
            disabled={!name.trim()}
            loading={busy}
            onPress={save}
          />
        </>
      }>
      <Stack.Screen
        options={{
          title: group ? group.name : t('groups.newTitle'),
          headerRight: group ? () => <IconButton name="trash-outline" label={t('groups.delete')} onPress={confirmDelete} /> : undefined,
        }}
      />

      <TextField label={t('groups.name')} placeholder={t('groups.namePlaceholder')} value={name} onChangeText={setName} maxLength={40} autoFocus={!group} />

      <View style={{ gap: Spacing.two }}>
        <FieldLabel>{t('groups.color')}</FieldLabel>
        <Row gap={12}>
          {GROUP_COLORS.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ selected: color === c }}
              accessibilityLabel={c}
              onPress={() => setColor(c)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: GROUP_FILL[c],
                borderWidth: 2,
                borderColor: color === c ? theme.text : 'transparent',
              }}
            />
          ))}
        </Row>
      </View>

      <Section title={t('groups.members', { n: members.length })}>
        <FriendPicker selected={members} onChange={setMembersState} showGroups={false} />
      </Section>
    </Screen>
  );
}
