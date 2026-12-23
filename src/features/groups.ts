import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';
import type { FriendGroup, FriendGroupColor } from '@/lib/types';

/** My friend groups ("Uni", "High school"), each with its member ids. Private to me. */
export function useFriendGroups() {
  return useQuery({
    queryKey: ['friend-groups'],
    queryFn: async () => {
      const rows = unwrap(
        await supabase.from('friend_groups').select('*, members:friend_group_members(user_id)').order('created_at'),
      ) as unknown as (Omit<FriendGroup, 'member_ids'> & { members: { user_id: string }[] })[];
      return rows.map<FriendGroup>(({ members, ...g }) => ({ ...g, member_ids: members.map((m) => m.user_id) }));
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['friend-groups'] });
}

export function useCreateGroup() {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: async (v: { name: string; color: FriendGroupColor; memberIds: string[] }) => {
      const group = unwrap(
        await supabase.from('friend_groups').insert({ name: v.name, color: v.color }).select('id').single(),
      ) as { id: string };
      if (v.memberIds.length) {
        unwrap(
          await supabase
            .from('friend_group_members')
            .insert(v.memberIds.map((user_id) => ({ group_id: group.id, user_id }))),
        );
      }
      return group.id;
    },
    onSuccess,
  });
}

export function useUpdateGroup(groupId: string) {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: async (patch: { name?: string; color?: FriendGroupColor }) =>
      unwrap(await supabase.from('friend_groups').update(patch).eq('id', groupId)),
    onSuccess,
  });
}

/** Replaces the member list: adds the new ones, removes the dropped ones. */
export function useSetGroupMembers(groupId: string) {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: async ({ before, after }: { before: string[]; after: string[] }) => {
      const added = after.filter((id) => !before.includes(id));
      const removed = before.filter((id) => !after.includes(id));
      if (added.length) {
        unwrap(
          await supabase.from('friend_group_members').insert(added.map((user_id) => ({ group_id: groupId, user_id }))),
        );
      }
      if (removed.length) {
        unwrap(await supabase.from('friend_group_members').delete().eq('group_id', groupId).in('user_id', removed));
      }
    },
    onSuccess,
  });
}

export function useDeleteGroup() {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: async (groupId: string) => {
      // RLS turns a refused delete into "0 rows", not an error: ask for the row back and say so.
      const rows = unwrap(await supabase.from('friend_groups').delete().eq('id', groupId).select('id'));
      if (!rows?.length) throw new Error('Not allowed: this group was not deleted');
    },
    onSuccess,
  });
}

export const GROUP_COLORS: FriendGroupColor[] = ['amber', 'rose', 'sage', 'cream'];
