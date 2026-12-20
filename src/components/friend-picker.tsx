import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { UserRow } from '@/components/cards';
import { Button, Chip, EmptyState, Icon, Loading, Row, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFriends } from '@/features/friends';
import { useFriendGroups } from '@/features/groups';
import { useT } from '@/lib/i18n';

type Props = {
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Friends that can't be picked (e.g. already invited). */
  disabledIds?: string[];
  /** Show my groups as one-tap shortcuts (off when editing a group itself). */
  showGroups?: boolean;
};

export function FriendPicker({ selected, onChange, disabledIds = [], showGroups = true }: Props) {
  const t = useT();
  const friends = useFriends();
  const groups = useFriendGroups();
  const [filter, setFilter] = useState('');

  if (friends.isPending) return <Loading />;
  if (!friends.data?.length) {
    return (
      <EmptyState
        icon="people-outline"
        title={t('picker.noFriends')}
        body={t('picker.noFriendsBody')}
        action={<Button small variant="secondary" title={t('picker.find')} onPress={() => router.push('/friends')} />}
      />
    );
  }

  const term = filter.trim().toLowerCase();
  const list = friends.data.filter(
    (f) => !term || f.display_name.toLowerCase().includes(term) || f.username.includes(term),
  );
  const allSelectable = list.filter((f) => !disabledIds.includes(f.id)).map((f) => f.id);
  const allSelected = allSelectable.length > 0 && allSelectable.every((id) => selected.includes(id));

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  // Tapping a group selects everyone in it; tapping it again clears them.
  const groupChips = showGroups
    ? (groups.data ?? [])
        .map((g) => ({ group: g, ids: g.member_ids.filter((id) => !disabledIds.includes(id)) }))
        .filter((g) => g.ids.length > 0)
    : [];
  const toggleGroup = (ids: string[]) => {
    const on = ids.every((id) => selected.includes(id));
    onChange(on ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])]);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      {groupChips.length ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {groupChips.map(({ group, ids }) => (
            <Chip
              key={group.id}
              label={`${group.name} · ${ids.length}`}
              icon="albums-outline"
              selected={ids.every((id) => selected.includes(id))}
              onPress={() => toggleGroup(ids)}
            />
          ))}
        </Row>
      ) : null}
      <TextField placeholder={t('picker.filter')} value={filter} onChangeText={setFilter} />
      <Button
        small
        variant="ghost"
        title={allSelected ? t('picker.clear') : t('picker.selectAll')}
        onPress={() =>
          onChange(allSelected ? selected.filter((id) => !allSelectable.includes(id)) : [...new Set([...selected, ...allSelectable])])
        }
        style={{ alignSelf: 'flex-start' }}
      />
      {list.map((f) => {
        const disabled = disabledIds.includes(f.id);
        const on = selected.includes(f.id);
        return (
          <UserRow
            key={f.id}
            user={f}
            subtitle={disabled ? t('picker.already') : `@${f.username}`}
            onPress={() => !disabled && toggle(f.id)}
            right={
              <Icon
                name={disabled ? 'checkmark-done' : on ? 'checkmark-circle' : 'ellipse-outline'}
                size={26}
                color={disabled ? 'textSecondary' : on ? 'primary' : 'textSecondary'}
              />
            }
          />
        );
      })}
    </View>
  );
}
