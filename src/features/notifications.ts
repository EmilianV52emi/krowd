import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { supabase, unwrap } from '@/lib/supabase';
import type { AppNotification } from '@/lib/types';

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('notifications')
          .select(
            '*, actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_url), event:events(id, title), outing:outings(id, venue_name)',
          )
          .order('created_at', { ascending: false })
          .limit(100),
      ) as unknown as AppNotification[],
  });
}

export function useUnreadCount() {
  const { data } = useNotifications();
  return data?.filter((n) => !n.read_at).length ?? 0;
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

/** Keeps the inbox (and anything a notification implies changed) fresh. */
export function useNotificationsRealtime(userId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          qc.invalidateQueries({ queryKey: ['notifications'] });
          const kind = (payload.new as AppNotification).kind;
          if (kind.startsWith('friend')) {
            qc.invalidateQueries({ queryKey: ['friends'] });
            qc.invalidateQueries({ queryKey: ['friend-requests'] });
          }
          if (kind === 'event_invite') qc.invalidateQueries({ queryKey: ['my-events'] });
          if (kind.startsWith('outing')) qc.invalidateQueries({ queryKey: ['outings'] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}
