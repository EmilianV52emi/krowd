import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isMissingColumn, supabase, unwrap } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
import type { PartyEvent } from '@/lib/types';

/** Co-hosts of a party (user ids). Pass undefined for official events: they never have any. */
export function useCohosts(eventId: string | undefined) {
  return useQuery({
    queryKey: ['cohosts', eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const { data, error } = await supabase.from('event_cohosts').select('user_id').eq('event_id', eventId!);
      // Before 20261229000001_cohosts.sql runs there's no table: nobody is a co-host.
      if (error && (error.code === '42P01' || error.code === 'PGRST205' || isMissingColumn(error, 'event_cohosts'))) {
        console.warn('[cohosts] table missing. Run supabase/migrations/20261229000001_cohosts.sql', error);
        return [] as string[];
      }
      return (unwrap({ data, error }) ?? []).map((r) => r.user_id as string);
    },
  });
}

/**
 * Host or co-host of this party: may edit it, invite, manage "who brings what" and receipts.
 * Only the host (event.host_id) deletes it for good or names co-hosts.
 */
export function useCanManage(event: Pick<PartyEvent, 'id' | 'host_id' | 'event_kind'> | null | undefined) {
  const { userId } = useAuth();
  const isParty = !!event && event.event_kind !== 'official_event';
  const cohosts = useCohosts(isParty ? event?.id : undefined);
  const isHost = !!event && event.host_id === userId;
  const isCohost = isParty && !!userId && !!cohosts.data?.includes(userId);
  return { isHost, isCohost, canManage: isHost || isCohost, cohostIds: cohosts.data ?? [], loading: isParty && cohosts.isPending };
}

/** Host only: make a guest co-host, or take it back. */
export function useSetCohost(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, on }: { userId: string; on: boolean }) => {
      if (on) {
        unwrap(await supabase.from('event_cohosts').insert({ event_id: eventId, user_id: userId }));
        return;
      }
      // A refused delete comes back as 0 rows, not an error: ask for the row and say so.
      const rows = unwrap(await supabase.from('event_cohosts').delete().eq('event_id', eventId).eq('user_id', userId).select('user_id'));
      if (!rows?.length) throw new Error('Not allowed: the co-host was not removed');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['cohosts', eventId] }),
  });
}
