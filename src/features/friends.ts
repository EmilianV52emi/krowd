import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';
import type { FriendshipStatus, Profile } from '@/lib/types';

export function useFriends() {
  return useQuery({
    queryKey: ['friends'],
    queryFn: async () => unwrap(await supabase.rpc('my_friends')) as Profile[],
  });
}

export function useFriendRequests() {
  return useQuery({
    queryKey: ['friend-requests'],
    queryFn: async () => {
      const [incoming, outgoing] = await Promise.all([
        supabase.rpc('incoming_friend_requests'),
        supabase.rpc('outgoing_friend_requests'),
      ]);
      return { incoming: unwrap(incoming) as Profile[], outgoing: unwrap(outgoing) as Profile[] };
    },
  });
}

export function useBlockedUsers() {
  return useQuery({
    queryKey: ['blocked'],
    queryFn: async () => unwrap(await supabase.rpc('blocked_users')) as Profile[],
  });
}

export function useProfileSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ['search', term],
    enabled: term.length >= 2,
    queryFn: async () => unwrap(await supabase.rpc('search_profiles', { q: term })) as Profile[],
    staleTime: 30_000,
  });
}

export function useProfile(id: string | undefined) {
  return useQuery({
    queryKey: ['profile', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('profiles').select('*').eq('id', id!).maybeSingle()) as Profile | null,
  });
}

export function useFriendshipStatus(id: string | undefined) {
  return useQuery({
    queryKey: ['friendship', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.rpc('friendship_status', { other: id })) as FriendshipStatus,
  });
}

export type FriendAction = 'request' | 'accept' | 'decline' | 'remove' | 'block' | 'unblock';

export function useFriendAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, userId }: { action: FriendAction; userId: string }) => {
      const res =
        action === 'request'
          ? await supabase.rpc('send_friend_request', { target: userId })
          : action === 'accept' || action === 'decline'
            ? await supabase.rpc('respond_friend_request', { other: userId, accept: action === 'accept' })
            : action === 'remove'
              ? await supabase.rpc('remove_friend', { other: userId })
              : action === 'block'
                ? await supabase.rpc('block_user', { other: userId })
                : await supabase.rpc('unblock_user', { other: userId });
      unwrap(res);
    },
    onSuccess: (_d, { userId }) => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      qc.invalidateQueries({ queryKey: ['friend-requests'] });
      qc.invalidateQueries({ queryKey: ['blocked'] });
      qc.invalidateQueries({ queryKey: ['friendship', userId] });
      qc.invalidateQueries({ queryKey: ['outings'] });
    },
  });
}

export function useReport() {
  return useMutation({
    mutationFn: async (r: { target_type: 'profile' | 'event' | 'outing'; target_id: string; reason: string }) =>
      unwrap(await supabase.from('reports').insert(r)),
  });
}
