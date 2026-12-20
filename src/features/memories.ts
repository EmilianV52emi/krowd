import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';
import type { Memory } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';

// "I was there": past parties on your profile. Posting needs a "going" RSVP and the party
// to have started (checked by the database too).

/** Someone's posts, newest party first. Public on profiles, except to people blocked either way (RLS). */
export function useMemories(userId: string | undefined) {
  return useQuery({
    queryKey: ['memories', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase.from('event_memories').select('*').eq('user_id', userId!).order('starts_at', { ascending: false }),
      ) as Memory[],
  });
}

export function useMemory(id: string | undefined) {
  return useQuery({
    queryKey: ['memory', id],
    enabled: !!id,
    queryFn: async () => unwrap(await supabase.from('event_memories').select('*').eq('id', id!).maybeSingle()) as Memory | null,
  });
}

/** My post for a party, if I made one. */
export function useMyMemoryFor(eventId: string | undefined) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['memory-for', eventId, userId],
    enabled: !!eventId && !!userId,
    queryFn: async () =>
      unwrap(
        await supabase.from('event_memories').select('*').eq('event_id', eventId!).eq('user_id', userId!).maybeSingle(),
      ) as Memory | null,
  });
}

export type PastParty = { id: string; title: string; starts_at: string; cover_url: string | null; place_photo_url: string | null };

/** Parties I said I was going to that have already started, and that I haven't posted yet. */
export function usePostableParties() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['postable-parties', userId],
    enabled: !!userId,
    queryFn: async () => {
      const [rows, posted] = await Promise.all([
        supabase
          .from('event_guests')
          .select('event:events!inner(id, title, starts_at, cover_url, place_photo_url)')
          .eq('user_id', userId!)
          .eq('status', 'going')
          .lte('event.starts_at', new Date().toISOString()),
        supabase.from('event_memories').select('event_id').eq('user_id', userId!),
      ]);
      const done = new Set((unwrap(posted) ?? []).map((m: { event_id: string | null }) => m.event_id));
      return (unwrap(rows) as unknown as { event: PastParty }[])
        .map((r) => r.event)
        .filter((e) => !done.has(e.id))
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    },
  });
}

export function useSaveMemory() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return useMutation({
    mutationFn: async (input: { id?: string; eventId?: string; photo_url: string | null; caption: string | null }) => {
      const fields = { photo_url: input.photo_url, caption: input.caption };
      const res = input.id
        ? await supabase.from('event_memories').update(fields).eq('id', input.id).select('*').single()
        : await supabase.from('event_memories').insert({ event_id: input.eventId, ...fields }).select('*').single();
      return unwrap(res) as Memory;
    },
    onSuccess: (m) => {
      qc.setQueryData(['memory', m.id], m);
      qc.invalidateQueries({ queryKey: ['memories', userId] });
      qc.invalidateQueries({ queryKey: ['memory-for', m.event_id] });
      qc.invalidateQueries({ queryKey: ['postable-parties'] });
    },
  });
}

export function useDeleteMemory() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return useMutation({
    mutationFn: async (m: Memory) => unwrap(await supabase.from('event_memories').delete().eq('id', m.id)),
    onSuccess: (_d, m) => {
      qc.removeQueries({ queryKey: ['memory', m.id] });
      qc.invalidateQueries({ queryKey: ['memories', userId] });
      qc.invalidateQueries({ queryKey: ['memory-for', m.event_id] });
      qc.invalidateQueries({ queryKey: ['postable-parties'] });
    },
  });
}
