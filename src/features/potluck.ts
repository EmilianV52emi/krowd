import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui';
import type { TKey } from '@/lib/i18n';
import { supabase, unwrap } from '@/lib/supabase';
import type { BringMode, PotluckCategory, PotluckContribution, PotluckItem } from '@/lib/types';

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
    mutationFn: async (v: { name: string; category: PotluckCategory; sort?: number; mode?: BringMode }) =>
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

/** Host only: a category is either "each brings something" or a shared shopping list. */
export function useSetCategoryMode(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { id: string; mode: BringMode }) =>
      unwrap(await supabase.from('potluck_items').update({ mode: v.mode }).eq('id', v.id)),
    onSettled,
  });
}

/** Host only: who buys this shopping list (null = the host). */
export function useSetShopper(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { id: string; shopperId: string | null }) =>
      unwrap(await supabase.from('potluck_items').update({ shopper_id: v.shopperId }).eq('id', v.id)),
    onSettled,
  });
}

/** The category's shopper as the server sees it: the picked one while they're going, else the host. */
export function effectiveShopper(category: Pick<PotluckItem, 'shopper_id'>, hostId: string, goingIds: Set<string>) {
  return category.shopper_id && goingIds.has(category.shopper_id) ? category.shopper_id : hostId;
}

/** Host or shopper: tick a shopping-list line as bought. Flips at once, the server confirms. */
export function useSetPurchased(eventId: string) {
  const qc = useQueryClient();
  const key = ['potluck', eventId];
  return useMutation({
    mutationFn: async (v: { id: string; value: boolean }) =>
      unwrap(await supabase.rpc('set_contribution_purchased', { p_id: v.id, p_value: v.value })),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<BringCategory[]>(key);
      qc.setQueryData<BringCategory[]>(key, (cats) =>
        cats?.map((c) => ({
          ...c,
          contributions: c.contributions.map((x) => (x.id === v.id ? { ...x, is_purchased: v.value } : x)),
        })),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/** Owner only: "personal (don't split)" on their own shopping-list line. */
export function useSetPersonal(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { id: string; value: boolean }) =>
      unwrap(await supabase.from('potluck_contributions').update({ is_personal: v.value }).eq('id', v.id)),
    onSettled,
  });
}

export function useAddContribution(eventId: string) {
  const onSettled = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { itemId: string; body: string; isPersonal?: boolean }) =>
      unwrap(
        await supabase
          .from('potluck_contributions')
          .insert({ item_id: v.itemId, event_id: eventId, body: v.body, is_personal: !!v.isPersonal }),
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
  { key: 'bring.preset.other', category: 'other' },
];
