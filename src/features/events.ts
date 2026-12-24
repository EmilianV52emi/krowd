import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useAuth } from '@/providers/auth-provider';
import { joinAsGuest } from '@/lib/guest-auth';
import { isMissingColumn, supabase, unwrap } from '@/lib/supabase';
import type { Coords } from '@/lib/location';
import type { DiscoverEvent, EventGuest, PartyEvent, PublicEventPreview, RecommendedEvent, RsvpStatus } from '@/lib/types';

export type MyEvent = { status: RsvpStatus; event: PartyEvent };

/** A party leaves Home for the Archive this long after it starts. */
export const ARCHIVE_AFTER_MS = 3 * 3600_000;
/** How far back to look for multi-day events (festivals) that are still on. */
const MULTI_DAY_LOOKBACK_MS = 14 * 24 * 3600_000;

/** Still listed: 3 hours past the start, or until the end of a multi-day event, whichever is later. */
export function stillOn(e: Pick<PartyEvent, 'starts_at' | 'ends_at'>, now = Date.now()) {
  const start = new Date(e.starts_at).getTime();
  return Math.max(start + ARCHIVE_AFTER_MS, e.ends_at ? new Date(e.ends_at).getTime() : start) > now;
}

/** Every upcoming (or started less than 3 hours ago) event I'm on the guest list of, including ones I host. */
export function useMyEvents() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['my-events'],
    enabled: !!userId,
    // Re-check now and then so a party slips into the Archive without a manual refresh.
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      // Looks back two weeks so a festival that started days ago stays on Home until it ends.
      const since = new Date(Date.now() - MULTI_DAY_LOOKBACK_MS).toISOString();
      const rows = unwrap(
        await supabase
          .from('event_guests')
          .select('status, event:events!inner(*)')
          .eq('user_id', userId!)
          .gte('event.starts_at', since),
      ) as unknown as MyEvent[];
      return rows.filter((r) => stillOn(r.event)).sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at));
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
      // A multi-day event that's still on stays on Home, not here.
      return rows.filter((r) => !stillOn(r.event)).sort((a, b) => b.event.starts_at.localeCompare(a.event.starts_at));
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

/**
 * Home's Recommended rail: public official events from verified organizers (featured first),
 * still upcoming or started less than 3 hours ago.
 */
export function useRecommendedEvents() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['recommended-events'],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - MULTI_DAY_LOOKBACK_MS).toISOString();
      const { data, error } = await supabase
        .from('events')
        .select(
          'id, title, starts_at, ends_at, place_name, area, county, lat, lng, cover_url, place_photo_url, ticket_price, currency, ticket_url, is_featured, host:profiles!events_host_id_fkey(id, display_name, is_verified_organizer)',
        )
        .eq('visibility', 'public')
        .is('canceled_at', null)
        .or('is_featured.eq.true,event_kind.eq.official_event')
        .gte('starts_at', since)
        .order('is_featured', { ascending: false })
        .order('starts_at', { ascending: true })
        .limit(40);
      // Before 20261225000001_verified_organizers.sql runs, Home simply has no Recommended rail.
      if (error && (isMissingColumn(error, 'is_featured') || isMissingColumn(error, 'event_kind') || isMissingColumn(error, 'ticket_url'))) {
        console.warn('[events] Recommended needs supabase/migrations/20261225000001_verified_organizers.sql', error);
        return [];
      }
      // Upcoming, or a multi-day event that's still on. Home orders them by the user's county.
      return (unwrap({ data, error }) as unknown as RecommendedEvent[]).filter((e) => stillOn(e));
    },
  });
}

export function useGuests(eventId: string | undefined) {
  return useQuery({
    queryKey: ['guests', eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const run = (profileCols: string) =>
        supabase
          .from('event_guests')
          .select(`*, profile:profiles!event_guests_user_id_fkey(${profileCols})`)
          .eq('event_id', eventId!)
          .order('responded_at', { ascending: false, nullsFirst: false });
      let res = await run('id, username, display_name, avatar_url, is_guest');
      // Before 20261230000001_guest_join.sql runs there's no is_guest: the list works without the badge.
      if (isMissingColumn(res.error, 'is_guest')) res = await run('id, username, display_name, avatar_url');
      return unwrap(res) as unknown as EventGuest[];
    },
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
  | 'split_bill_enabled'
  | 'music_requests_enabled'
  | 'allow_guests'
> &
  // Only the "Post event" form (verified organizers) sends these.
  Partial<Pick<PartyEvent, 'event_kind' | 'ticket_url' | 'currency' | 'county'>>;

// -----------------------------------------------------------------------------
// One party shows up in three caches: its page (['event', id]), Home
// (['my-events']) and the Archive (['archived-events']). Mutations patch all
// three at once, roll back on error and refetch them when done.
// -----------------------------------------------------------------------------
const LIST_KEYS: QueryKey[] = [['my-events'], ['archived-events']];
type Snapshot = [QueryKey, unknown][];

async function snapshotEvent(qc: QueryClient, eventId: string): Promise<Snapshot> {
  const keys: QueryKey[] = [['event', eventId], ...LIST_KEYS];
  // A refetch in flight would land after the patch and undo it.
  await Promise.all(keys.map((queryKey) => qc.cancelQueries({ queryKey })));
  return keys.map((k) => [k, qc.getQueryData(k)]);
}

function restore(qc: QueryClient, snap: Snapshot | undefined) {
  snap?.forEach(([k, data]) => qc.setQueryData(k, data));
}

function patchEvent(qc: QueryClient, eventId: string, patch: Partial<PartyEvent>) {
  qc.setQueryData<PartyEvent | null>(['event', eventId], (e) => (e ? { ...e, ...patch } : e));
  for (const k of LIST_KEYS) {
    qc.setQueryData<MyEvent[]>(k, (list) => list?.map((x) => (x.event.id === eventId ? { ...x, event: { ...x.event, ...patch } } : x)));
  }
}

function dropEvent(qc: QueryClient, eventId: string) {
  for (const k of LIST_KEYS) qc.setQueryData<MyEvent[]>(k, (list) => list?.filter((x) => x.event.id !== eventId));
}

function refreshEvent(qc: QueryClient, eventId: string) {
  qc.invalidateQueries({ queryKey: ['event', eventId] });
  for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
  qc.invalidateQueries({ queryKey: ['discover-events'] });
  qc.invalidateQueries({ queryKey: ['recommended-events'] });
}

export function useSaveEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: EventInput }) => {
      const run = (row: Partial<EventInput>) =>
        id
          ? supabase.from('events').update(row).eq('id', id).select('*').single()
          : supabase.from('events').insert(row).select('*').single();
      // Nice-to-have columns whose migration may not have run yet: save the party without them
      // instead of failing. music_requests_enabled → 20261221000004_music_requests.sql,
      // currency / county → 20261227000001_currency_county.sql (then it's in lei, without a county).
      let row: Partial<EventInput> = input;
      let res = await run(row);
      for (let i = 0; i < 3 && res.error; i++) {
        if (isMissingColumn(res.error, 'allow_guests')) {
          console.warn('[events] allow_guests missing, saved without it. Run supabase/migrations/20261230000001_guest_join.sql', res.error);
          const { allow_guests: _g, ...rest } = row;
          row = rest;
        } else if (isMissingColumn(res.error, 'music_requests_enabled')) {
          console.warn('[events] music_requests_enabled missing, saved without it. Run supabase/migrations/20261221000004_music_requests.sql', res.error);
          const { music_requests_enabled: _skip, ...rest } = row;
          row = rest;
        } else if (isMissingColumn(res.error, 'currency') || isMissingColumn(res.error, 'county')) {
          console.warn('[events] currency/county missing, saved without them. Run supabase/migrations/20261227000001_currency_county.sql', res.error);
          const { currency: _c, county: _k, ...rest } = row;
          row = rest;
        } else break;
        res = await run(row);
      }
      return unwrap(res) as PartyEvent;
    },
    // The id comes from the server, so a new party lands in the caches as soon as it exists:
    // Home shows it straight away, before the refetch.
    onSuccess: (event, { id }) => {
      qc.setQueryData(['event', event.id], event);
      if (id) patchEvent(qc, event.id, event);
      else {
        qc.setQueryData<MyEvent[]>(['my-events'], (list) =>
          list
            ? [...list.filter((x) => x.event.id !== event.id), { status: 'going' as const, event }].sort((a, b) =>
                a.event.starts_at.localeCompare(b.event.starts_at),
              )
            : list,
        );
      }
    },
    onSettled: (event) => {
      for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ['discover-events'] });
      qc.invalidateQueries({ queryKey: ['recommended-events'] });
      if (event) qc.invalidateQueries({ queryKey: ['guests', event.id] });
    },
  });
}

/** The party's on/off settings the host can change from the party page. */
export type EventFlag = 'split_bill_enabled' | 'music_requests_enabled';

/** Host only: flip one of those settings. Flips at once, the server confirms. */
export function useSetEventFlag(eventId: string, flag: EventFlag) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) =>
      unwrap(await supabase.from('events').update({ [flag]: enabled }).eq('id', eventId).select('*').single()) as PartyEvent,
    onMutate: async (enabled) => {
      const snap = await snapshotEvent(qc, eventId);
      patchEvent(qc, eventId, { [flag]: enabled });
      return { snap };
    },
    onSuccess: (event) => patchEvent(qc, eventId, event),
    // Network / permission / schema error: the switch goes straight back; the caller shows the error.
    onError: (_e, _enabled, ctx) => restore(qc, ctx?.snap),
    onSettled: () => refreshEvent(qc, eventId),
  });
}

/** Host only, after cancelling: deletes the party for good (cancellation notices stay with guests). */
export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (eventId: string) => unwrap(await supabase.rpc('delete_event', { p_event_id: eventId })),
    onMutate: async (eventId) => {
      const snap = await snapshotEvent(qc, eventId);
      dropEvent(qc, eventId);
      return { snap };
    },
    onError: (_e, _eventId, ctx) => restore(qc, ctx?.snap),
    onSuccess: (_d, eventId) => qc.removeQueries({ queryKey: ['event', eventId] }),
    onSettled: () => {
      for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
    },
  });
}

/** A guest takes a (cancelled) party off their own list: they leave it. */
export function useLeaveEvent() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return useMutation({
    mutationFn: async (eventId: string) =>
      unwrap(await supabase.from('event_guests').delete().eq('event_id', eventId).eq('user_id', userId!)),
    onMutate: async (eventId) => {
      const snap = await snapshotEvent(qc, eventId);
      dropEvent(qc, eventId);
      return { snap };
    },
    onError: (_e, _eventId, ctx) => restore(qc, ctx?.snap),
    onSettled: () => {
      for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
    },
  });
}

/** Host only: cancels the party (it stays, marked cancelled) and tells every guest. Returns how many were told. */
export function useCancelEvent(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reason: string) =>
      unwrap(await supabase.rpc('cancel_event', { p_event_id: eventId, p_reason: reason.trim() || null })) as number,
    onMutate: async (reason) => {
      const snap = await snapshotEvent(qc, eventId);
      patchEvent(qc, eventId, { canceled_at: new Date().toISOString(), cancel_reason: reason.trim() || null });
      return { snap };
    },
    onError: (_e, _reason, ctx) => restore(qc, ctx?.snap),
    onSettled: () => refreshEvent(qc, eventId),
  });
}

export function useRsvp(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    // No +1s: p_plus_ones keeps its default (0); bringing a friend means sending them the invite.
    mutationFn: async (v: { status: Exclude<RsvpStatus, 'invited'> }) =>
      unwrap(await supabase.rpc('rsvp', { p_event: eventId, p_status: v.status })),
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
export function useDiscoverEvents(coords: Coords | null, radiusM: number, county: string | null = null) {
  // Round so tiny GPS jitter doesn't refetch.
  const lat = coords ? Math.round(coords.lat * 1000) / 1000 : null;
  const lng = coords ? Math.round(coords.lng * 1000) / 1000 : null;
  return useQuery({
    queryKey: ['discover-events', lat, lng, radiusM, county],
    enabled: lat != null && lng != null,
    queryFn: async () => {
      const base = { p_lat: lat, p_lng: lng, p_radius_m: radiusM };
      // p_county: the whole county, not only what's within 50 km of its middle.
      let res = await supabase.rpc('discover_events', county ? { ...base, p_county: county } : base);
      // Before 20261227000001_currency_county.sql runs, the function has no p_county: use the distance only.
      if (res.error && county && (res.error.code === 'PGRST202' || /p_county/.test(res.error.message))) {
        console.warn('[events] discover_events has no p_county yet. Run supabase/migrations/20261227000001_currency_county.sql', res.error);
        res = await supabase.rpc('discover_events', base);
      }
      return unwrap(res) as DiscoverEvent[];
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-events'] });
      qc.invalidateQueries({ queryKey: ['invite-preview'] });
    },
  });
}

/** What /join/[code] shows before you're on the list. Works signed out (get_event_by_invite_code is open to anon). */
export type InvitePreview = {
  id: string;
  title: string;
  theme: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  area: string | null;
  venue_name: string | null;
  banner_url: string | null;
  host_name: string;
  host_avatar: string | null;
  going_count: number;
  allow_guests: boolean;
  is_member: boolean;
};

export function useInvitePreview(code: string | undefined, userId: string | null) {
  return useQuery({
    // Per user: "already on the list" changes once you join or sign in.
    queryKey: ['invite-preview', code, userId],
    enabled: !!code,
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc('get_event_by_invite_code', { p_code: code })) as InvitePreview[];
      return rows[0] ?? null;
    },
  });
}

export const JOIN_AS_GUEST_KEY = ['join-as-guest'];

/** Signs in anonymously and joins with just a name. Callbacks live here so they still run if the screen remounts mid-way. */
export function useJoinAsGuest() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: JOIN_AS_GUEST_KEY,
    mutationFn: ({ code, name }: { code: string; name: string }) => joinAsGuest(code, name),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profile'] });
      qc.invalidateQueries({ queryKey: ['invite-preview'] });
      qc.invalidateQueries({ queryKey: ['my-events'] });
    },
  });
}

/** Live updates for everything on an event screen (the party itself, guests, potluck, bill). */
export function useEventRealtime(eventId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!eventId) return;
    const filter = `event_id=eq.${eventId}`;
    const channel = supabase
      .channel(`event:${eventId}`)
      // The host edits, cancels or flips a setting.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, () => {
        qc.invalidateQueries({ queryKey: ['event', eventId] });
        for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_guests', filter }, () => {
        qc.invalidateQueries({ queryKey: ['guests', eventId] });
        qc.invalidateQueries({ queryKey: ['event', eventId] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'potluck_items', filter }, () =>
        qc.invalidateQueries({ queryKey: ['potluck', eventId] }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'potluck_contributions', filter }, () => {
        qc.invalidateQueries({ queryKey: ['potluck', eventId] });
        qc.invalidateQueries({ queryKey: ['bill', eventId] }); // personal sums per receipt
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_bills', filter }, () =>
        qc.invalidateQueries({ queryKey: ['bill', eventId] }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_cohosts', filter }, () =>
        qc.invalidateQueries({ queryKey: ['cohosts', eventId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, qc]);
}

/**
 * Home: I'm invited to / removed from a party, or one of my parties changes
 * (time, place, cancelled). Realtime only sends rows I'm allowed to read.
 */
export function useMyEventsRealtime(userId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
    };
    const isMine = (id: unknown) =>
      LIST_KEYS.some((k) => qc.getQueryData<MyEvent[]>(k)?.some((x) => x.event.id === id));
    const channel = supabase
      .channel(`my-events:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_guests', filter: `user_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, (p) => {
        const id = (p.new as { id?: string } | null)?.id ?? (p.old as { id?: string } | null)?.id;
        if (isMine(id)) refresh();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}
