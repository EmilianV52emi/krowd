import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { NOTIFICATION_SELECT } from '@/lib/notification-text';
import { showWebAlert } from '@/lib/push';
import { supabase, unwrap } from '@/lib/supabase';
import type { AppNotification } from '@/lib/types';

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('notifications')
          .select(NOTIFICATION_SELECT)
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
          if (kind.startsWith('outing') || kind === 'friend_out') qc.invalidateQueries({ queryKey: ['outings'] });
          // On the web the app has no push: a hidden tab gets a system alert instead (if allowed).
          showWebAlert((payload.new as AppNotification).id);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}
