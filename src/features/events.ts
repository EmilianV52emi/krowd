import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useAuth } from '@/providers/auth-provider';
import { isMissingSchema, supabase, unwrap } from '@/lib/supabase';
import type { Coords } from '@/lib/location';
import type { DiscoverEvent, EventGuest, PartyEvent, PublicEventPreview, RsvpStatus } from '@/lib/types';

export type MyEvent = { status: RsvpStatus; event: PartyEvent };

/** A party leaves Home for the Archive this long after it starts. */
export const ARCHIVE_AFTER_MS = 3 * 3600_000;

/** Every upcoming (or started less than 3 hours ago) event I'm on the guest list of, including ones I host. */
export function useMyEvents() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['my-events'],
    enabled: !!userId,
    // Re-check now and then so a party slips into the Archive without a manual refresh.
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - ARCHIVE_AFTER_MS).toISOString();
      const rows = unwrap(
        await supabase
          .from('event_guests')
          .select('status, event:events!inner(*)')
          .eq('user_id', userId!)
          .gte('event.starts_at', since),
      ) as unknown as MyEvent[];
      return rows.sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at));
    },
  });
}

/** Past parties I hosted or said I'd go to (started over 3 hours ago), newest first. */
export function useArchivedEvents() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['archived-events'],
    enabled: !!userId,
    queryFn: async () => {
      const before = new Date(Date.now() - ARCHIVE_AFTER_MS).toISOString();
      const rows = unwrap(
        await supabase
          .from('event_guests')
          .select('status, event:events!inner(*)')
          .eq('user_id', userId!)
          .in('status', ['going', 'maybe'])
          .lt('event.starts_at', before)
          .order('starts_at', { referencedTable: 'events', ascending: false })
          .limit(100),
      ) as unknown as MyEvent[];
      return rows.sort((a, b) => b.event.starts_at.localeCompare(a.event.starts_at));
    },
  });
}

export function useEvent(id: string | undefined) {
  return useQuery({
    queryKey: ['event', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('events').select('*').eq('id', id!).maybeSingle()) as PartyEvent | null,
  });
}

export function useGuests(eventId: string | undefined) {
  return useQuery({
    queryKey: ['guests', eventId],
    enabled: !!eventId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('event_guests')
          .select('*, profile:profiles!event_guests_user_id_fkey(id, username, display_name, avatar_url)')
          .eq('event_id', eventId!)
          .order('responded_at', { ascending: false, nullsFirst: false }),
      ) as unknown as EventGuest[],
  });
}

export type EventInput = Pick<
  PartyEvent,
  | 'title'
  | 'theme'
  | 'description'
  | 'starts_at'
  | 'ends_at'
  | 'place_name'
  | 'address'
  | 'google_place_id'
  | 'lat'
  | 'lng'
  | 'guest_can_invite'
  | 'visibility'
  | 'capacity'
  | 'area'
  | 'ticket_price'
  | 'cover_url'
  | 'place_photo_url'
  | 'venue_public'
> & {
  /** Left out when the database doesn't have the split bill column yet. */
  split_bill_enabled?: boolean;
};

export function useSaveEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: EventInput }) => {
      const run = (row: Partial<EventInput>) =>
        id
          ? supabase.from('events').update(row).eq('id', id).select('*').single()
          : supabase.from('events').insert(row).select('*').single();
      let res = await run(input);
      // Split bill migration not run yet: save the party without it instead of failing.
      if (res.error && isMissingSchema(res.error, 'split_bill_enabled')) {
        console.warn('[events] split_bill_enabled missing — run supabase/migrations/20261221000002_split_bill.sql', res.error);
        const { split_bill_enabled: _skip, ...rest } = input;
        res = await run(rest);
      }
      return unwrap(res) as PartyEvent;
    },
    onSuccess: (event) => {
      qc.setQueryData(['event', event.id], event);
      qc.invalidateQueries({ queryKey: ['my-events'] });
    },
  });
}

/**
 * Whether the database has the split bill migration. A cheap `limit 0` probe, asked once;
 * the split bill switches stay hidden until it's there, so nothing breaks before it's run.
 */
export function useSplitBillReady() {
  const q = useQuery({
    queryKey: ['schema', 'split-bill'],
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const [ev, bills] = await Promise.all([
        supabase.from('events').select('split_bill_enabled').limit(0),
        supabase.from('event_bills').select('event_id').limit(0),
      ]);
      const error = ev.error ?? bills.error;
      if (error) console.warn('[split bill] not available yet:', error.code, error.message, error.hint);
      return !error;
    },
  });
  return q.data === true;
}

/** Host only: turn split bill on or off after the party exists. */
export function useSetSplitBill(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) =>
      unwrap(await supabase.from('events').update({ split_bill_enabled: enabled }).eq('id', eventId).select('*').single()) as PartyEvent,
    onMutate: (enabled) =>
      qc.setQueryData<PartyEvent | null>(['event', eventId], (e) => (e ? { ...e, split_bill_enabled: enabled } : e)),
    onSuccess: (event) => qc.setQueryData(['event', eventId], event),
    onError: () => qc.invalidateQueries({ queryKey: ['event', eventId] }),
  });
}

export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('events').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-events'] }),
  });
}

export function useRsvp(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { status: Exclude<RsvpStatus, 'invited'>; plusOnes?: number }) =>
      unwrap(await supabase.rpc('rsvp', { p_event: eventId, p_status: v.status, p_plus_ones: v.plusOnes ?? 0 })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['guests', eventId] });
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['tracks', eventId] }); // declining hides the share button
      qc.invalidateQueries({ queryKey: ['potluck', eventId] }); // declining releases claims
      qc.invalidateQueries({ queryKey: ['my-events'] });
      qc.invalidateQueries({ queryKey: ['discover-events'] });
    },
  });
}

export function useInviteFriends(eventId: string) {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return useMutation({
    mutationFn: async (userIds: string[]) =>
      unwrap(
        await supabase
          .from('event_guests')
          .insert(userIds.map((user_id) => ({ event_id: eventId, user_id, invited_by: userId }))),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['guests', eventId] }),
  });
}

export function useRemoveGuest(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) =>
      unwrap(await supabase.from('event_guests').delete().eq('event_id', eventId).eq('user_id', userId)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['guests', eventId] });
      qc.invalidateQueries({ queryKey: ['my-events'] });
    },
  });
}

export function useRegenerateInvite(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('regenerate_invite_code', { p_event: eventId })) as string,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event', eventId] }),
  });
}

/** Public parties near me (Discover). */
export function useDiscoverEvents(coords: Coords | null, radiusM: number) {
  // Round so tiny GPS jitter doesn't refetch.
  const lat = coords ? Math.round(coords.lat * 1000) / 1000 : null;
  const lng = coords ? Math.round(coords.lng * 1000) / 1000 : null;
  return useQuery({
    queryKey: ['discover-events', lat, lng, radiusM],
    enabled: lat != null && lng != null,
    queryFn: async () =>
      unwrap(await supabase.rpc('discover_events', { p_lat: lat, p_lng: lng, p_radius_m: radiusM })) as DiscoverEvent[],
    refetchInterval: 60_000,
  });
}

/** What a non-guest may see of a public party. */
export function usePublicEventPreview(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['public-event', id],
    enabled: !!id && enabled,
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc('public_event_preview', { p_event: id })) as PublicEventPreview[];
      return rows[0] ?? null;
    },
  });
}

export function useJoinPublicEvent(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('join_public_event', { p_event: eventId })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['guests', eventId] });
      qc.invalidateQueries({ queryKey: ['my-events'] });
      qc.invalidateQueries({ queryKey: ['discover-events'] });
    },
  });
}

export type EventPreview = {
  id: string;
  title: string;
  theme: string | null;
  starts_at: string;
  host_name: string;
  host_avatar: string | null;
  guest_count: number;
};

export function useEventPreview(code: string | undefined) {
  return useQuery({
    queryKey: ['event-preview', code],
    enabled: !!code,
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc('event_preview_by_code', { p_code: code })) as EventPreview[];
      return rows[0] ?? null;
    },
  });
}

export function useJoinByCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) =>
      unwrap(await supabase.rpc('join_event_by_code', { p_code: code })) as string,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-events'] }),
  });
}

/** Live updates for everything on an event screen (guests, potluck, bill). */
export function useEventRealtime(eventId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!eventId) return;
    const filter = `event_id=eq.${eventId}`;
    const channel = supabase
      .channel(`event:${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_guests', filter }, () => {
        qc.invalidateQueries({ queryKey: ['guests', eventId] });
        qc.invalidateQueries({ queryKey: ['event', eventId] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'potluck_items', filter }, () =>
        qc.invalidateQueries({ queryKey: ['potluck', eventId] }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'potluck_contributions', filter }, () =>
        qc.invalidateQueries({ queryKey: ['potluck', eventId] }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_bills', filter }, () =>
        qc.invalidateQueries({ queryKey: ['bill', eventId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, qc]);
}

