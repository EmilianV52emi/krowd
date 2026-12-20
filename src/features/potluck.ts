import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui';
import type { TKey } from '@/lib/i18n';
import { supabase, unwrap } from '@/lib/supabase';
import type { PotluckCategory, PotluckContribution, PotluckItem } from '@/lib/types';

/** A category the host made ("Drinks"), with what each guest wrote under it. */
export type BringCategory = PotluckItem & { contributions: PotluckContribution[] };

export function usePotluck(eventId: string | undefined) {
  return useQuery({
    queryKey: ['potluck', eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const [items, contributions] = await Promise.all([
        supabase.from('potluck_items').select('*').eq('event_id', eventId!).order('sort').order('created_at'),
        supabase.from('potluck_contributions').select('*').eq('event_id', eventId!).order('created_at'),
      ]);
      const all = unwrap(contributions) as PotluckContribution[];
      return (unwrap(items) as PotluckItem[]).map<BringCategory>((item) => ({
        ...item,
        contributions: all.filter((c) => c.item_id === item.id),
      }));
    },
  });
}

function useInvalidate(eventId: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['potluck', eventId] });
}

export function useAddCategory(eventId: string) {
  const onSuccess = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { name: string; category: PotluckCategory; sort?: number }) =>
      unwrap(await supabase.from('potluck_items').insert({ ...v, event_id: eventId })),
    onSuccess,
  });
}

export function useDeleteCategory(eventId: string) {
  const onSuccess = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('potluck_items').delete().eq('id', id)),
    onSuccess,
  });
}

export function useAddContribution(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { itemId: string; body: string }) =>
      unwrap(
        await supabase.from('potluck_contributions').insert({ item_id: v.itemId, event_id: eventId, body: v.body }),
      ),
    onSettled,
  });
}

export function useDeleteContribution(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('potluck_contributions').delete().eq('id', id)),
    onSettled,
  });
}

export const CATEGORY_ICON: Record<PotluckCategory, IconName> = {
  drinks: 'wine-outline',
  snacks: 'fast-food-outline',
  food: 'pizza-outline',
  supplies: 'cube-outline',
  other: 'ellipsis-horizontal',
};

/** Category ideas for the host; names are stored in the host's language. */
export const BRING_PRESETS: { key: TKey; category: PotluckCategory }[] = [
  { key: 'bring.preset.drinks', category: 'drinks' },
  { key: 'bring.preset.food', category: 'food' },
  { key: 'bring.preset.snacks', category: 'snacks' },
  { key: 'bring.preset.supplies', category: 'supplies' },
  { key: 'bring.preset.music', category: 'other' },
];
