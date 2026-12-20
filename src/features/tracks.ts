import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { lookupMusicLink, type MusicLink } from '@/lib/music-links';
import { supabase, unwrap } from '@/lib/supabase';
import type { EventTrack } from '@/lib/types';

// "Music for the night": the Spotify / YouTube links guests share for a party.

export function useTracks(eventId: string | undefined) {
  return useQuery({
    queryKey: ['tracks', eventId],
    enabled: !!eventId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('event_tracks')
          .select('*, profile:profiles(id, display_name, avatar_url, username)')
          .eq('event_id', eventId!)
          .order('created_at'),
      ) as EventTrack[],
  });
}

/** Shares links (looking up each one's title and cover first). */
export async function addTracks(eventId: string, links: MusicLink[]) {
  if (!links.length) return;
  const rows = await Promise.all(
    links.map(async (l) => {
      const info = await lookupMusicLink(l);
      return { event_id: eventId, url: l.url, platform: l.platform, kind: l.kind, title: info.title, thumbnail_url: info.thumbnail };
    }),
  );
  unwrap(await supabase.from('event_tracks').upsert(rows, { onConflict: 'event_id,user_id,url', ignoreDuplicates: true }));
}

export async function removeTracks(ids: string[]) {
  if (!ids.length) return;
  unwrap(await supabase.from('event_tracks').delete().in('id', ids));
}

export function useRemoveTrack(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => removeTracks([id]),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tracks', eventId] }),
  });
}
