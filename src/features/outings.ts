import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Coords } from '@/lib/location';
import { supabase, unwrap } from '@/lib/supabase';
import type { OutingCard, OutingVisibility, Place, Profile } from '@/lib/types';

/** Mine + friends' + ones I was specifically invited to. */
export function useFeedOutings() {
  return useQuery({
    queryKey: ['outings', 'feed'],
    queryFn: async () => unwrap(await supabase.rpc('feed_outings')) as OutingCard[],
  });
}

export function useNearbyOutings(coords: Coords | null, radiusM: number) {
  // Round so tiny GPS jitter doesn't refetch.
  const lat = coords ? Math.round(coords.lat * 1000) / 1000 : null;
  const lng = coords ? Math.round(coords.lng * 1000) / 1000 : null;
  return useQuery({
    queryKey: ['outings', 'nearby', lat, lng, radiusM],
    enabled: lat != null && lng != null,
    queryFn: async () =>
      unwrap(await supabase.rpc('nearby_outings', { p_lat: lat, p_lng: lng, p_radius_m: radiusM })) as OutingCard[],
    refetchInterval: 60_000,
  });
}

export function useOuting(id: string | undefined) {
  return useQuery({
    queryKey: ['outing', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('outing_cards').select('*').eq('id', id!).maybeSingle()) as OutingCard | null,
  });
}

export function useOutingJoiners(id: string | undefined) {
  return useQuery({
    queryKey: ['outing-joiners', id],
    enabled: !!id,
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('outing_joins')
          .select('profile:profiles(id, username, display_name, avatar_url)')
          .eq('outing_id', id!)
          .order('created_at'),
      ) as unknown as { profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'> }[];
      return rows.map((r) => r.profile);
    },
  });
}

export type OutingInput = {
  /** null = no venue yet; `area` is then used, rounded to ~1 km so the exact spot stays private. */
  place: Place | null;
  area: (Coords & { city: string | null }) | null;
  startsAt: Date;
  visibility: OutingVisibility;
  message: string;
  audience: string[];
};

export function useCreateOuting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: OutingInput) => {
      const round = (n: number) => Math.round(n * 100) / 100;
      const where = v.place ?? (v.area && { ...v.area, lat: round(v.area.lat), lng: round(v.area.lng) });
      if (!where) throw new Error('Missing location');
      return unwrap(
        await supabase.rpc('create_outing', {
          p_venue_name: v.place?.name ?? null,
          p_lat: where.lat,
          p_lng: where.lng,
          p_starts_at: v.startsAt.toISOString(),
          p_visibility: v.visibility,
          p_address: v.place?.address || null,
          p_google_place_id: v.place?.placeId ?? null,
          p_city: where.city,
          p_message: v.message.trim() || null,
          p_audience: v.visibility === 'specific' ? v.audience : [],
          p_place_photo_url: v.place?.isVenue ? (v.place.photoUrl ?? null) : null,
        }),
      ) as string;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outings'] }),
  });
}

export function useToggleJoin(outingId: string, userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (join: boolean) =>
      unwrap(
        join
          ? await supabase.from('outing_joins').insert({ outing_id: outingId, user_id: userId })
          : await supabase.from('outing_joins').delete().eq('outing_id', outingId).eq('user_id', userId),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outing', outingId] });
      qc.invalidateQueries({ queryKey: ['outing-joiners', outingId] });
      qc.invalidateQueries({ queryKey: ['outings'] });
    },
  });
}

/** How long before the start a night out can still be moved. */
export const CHANGE_CUTOFF_MS = 5 * 3600_000;

/** Whether the author may still move it: once, and not in the last 5 hours. */
export function canChangeOuting(o: Pick<OutingCard, 'changed_at' | 'starts_at'>) {
  return !o.changed_at && new Date(o.starts_at).getTime() - Date.now() >= CHANGE_CUTOFF_MS;
}

/** The one-time move: a new time, and a new place if `place` is given. Everyone coming is told. */
export function useChangeOuting(outingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { startsAt: Date; place: Place | null }) =>
      unwrap(
        await supabase.rpc('change_outing', {
          p_outing: outingId,
          p_starts_at: v.startsAt.toISOString(),
          p_venue_name: v.place?.name ?? null,
          p_lat: v.place?.lat ?? null,
          p_lng: v.place?.lng ?? null,
          p_address: v.place?.address || null,
          p_google_place_id: v.place?.placeId ?? null,
          p_city: v.place?.city ?? null,
          p_place_photo_url: v.place?.isVenue ? (v.place.photoUrl ?? null) : null,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outing', outingId] });
      qc.invalidateQueries({ queryKey: ['outings'] });
    },
  });
}

/** Cancelling deletes it; the database tells everyone who said they're coming. */
export function useDeleteOuting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('outings').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outings'] }),
  });
}
