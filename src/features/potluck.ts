import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui';
import type { TKey } from '@/lib/i18n';
import { supabase, unwrap } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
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

/** A line added on this device that the server hasn't confirmed yet: shown, but not tappable. */
export const isOptimistic = (id: string) => id.startsWith('optimistic:');

/**
 * A potluck change that shows at once: patch the cached list, roll back if the
 * server says no, then refetch. Lines also feed the bill (personal sums), so that's
 * refetched too.
 */
function useOptimisticPotluck<V>(
  eventId: string,
  mutationFn: (v: V) => Promise<unknown>,
  apply: (cats: BringCategory[], v: V) => BringCategory[],
) {
  const qc = useQueryClient();
  const key = ['potluck', eventId];
  return useMutation({
    mutationFn,
    onMutate: async (v: V) => {
      // A refetch in flight would land after the patch and undo it.
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<BringCategory[]>(key);
      qc.setQueryData<BringCategory[]>(key, (cats) => (cats ? apply(cats, v) : cats));
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.before),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['bill', eventId] });
    },
  });
}

const mapCategory = (cats: BringCategory[], id: string, patch: Partial<BringCategory>) =>
  cats.map((c) => (c.id === id ? { ...c, ...patch } : c));

const mapLine = (cats: BringCategory[], id: string, patch: Partial<PotluckContribution>) =>
  cats.map((c) => ({ ...c, contributions: c.contributions.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

export function useAddCategory(eventId: string) {
  const onSuccess = useInvalidate(eventId);
  return useMutation({
    mutationFn: async (v: { name: string; category: PotluckCategory; sort?: number; mode?: BringMode }) =>
      unwrap(await supabase.from('potluck_items').insert({ ...v, event_id: eventId })),
    onSuccess,
  });
}

export function useDeleteCategory(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // RLS turns a refused delete into "0 rows", not an error: ask for the row back and say so.
      const rows = unwrap(await supabase.from('potluck_items').delete().eq('id', id).select('id'));
      if (!rows?.length) throw new Error('Not allowed: this category was not deleted');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['potluck', eventId] });
      qc.invalidateQueries({ queryKey: ['bill', eventId] });
    },
  });
}

/** Host only: a category is either "each brings something" or a shared shopping list. */
export function useSetCategoryMode(eventId: string) {
  return useOptimisticPotluck(
    eventId,
    async (v: { id: string; mode: BringMode }) =>
      unwrap(await supabase.from('potluck_items').update({ mode: v.mode }).eq('id', v.id)),
    (cats, v) => mapCategory(cats, v.id, { mode: v.mode }),
  );
}

/** Host only: who buys this shopping list (null = the host). */
export function useSetShopper(eventId: string) {
  return useOptimisticPotluck(
    eventId,
    async (v: { id: string; shopperId: string | null }) =>
      unwrap(await supabase.from('potluck_items').update({ shopper_id: v.shopperId }).eq('id', v.id)),
    (cats, v) => mapCategory(cats, v.id, { shopper_id: v.shopperId }),
  );
}

/** The category's shopper as the server sees it: the picked one while they're going, else the host. */
export function effectiveShopper(category: Pick<PotluckItem, 'shopper_id'>, hostId: string, goingIds: Set<string>) {
  return category.shopper_id && goingIds.has(category.shopper_id) ? category.shopper_id : hostId;
}

/** Host or shopper: tick a shopping-list line as bought. Flips at once, the server confirms. */
export function useSetPurchased(eventId: string) {
  return useOptimisticPotluck(
    eventId,
    async (v: { id: string; value: boolean }) =>
      unwrap(await supabase.rpc('set_contribution_purchased', { p_id: v.id, p_value: v.value })),
    (cats, v) => mapLine(cats, v.id, { is_purchased: v.value }),
  );
}

/** Owner only: "personal (don't split)" on their own shopping-list line. */
export function useSetPersonal(eventId: string) {
  return useOptimisticPotluck(
    eventId,
    async (v: { id: string; value: boolean }) =>
      unwrap(await supabase.from('potluck_contributions').update({ is_personal: v.value }).eq('id', v.id)),
    (cats, v) => mapLine(cats, v.id, { is_personal: v.value }),
  );
}

export function useAddContribution(eventId: string) {
  const { userId } = useAuth();
  return useOptimisticPotluck(
    eventId,
    async (v: { itemId: string; body: string; isPersonal?: boolean }) =>
      unwrap(
        await supabase
          .from('potluck_contributions')
          .insert({ item_id: v.itemId, event_id: eventId, body: v.body, is_personal: !!v.isPersonal }),
      ),
    (cats, v) =>
      cats.map((c) =>
        c.id === v.itemId
          ? {
              ...c,
              contributions: [
                ...c.contributions,
                {
                  id: `optimistic:${Date.now()}`,
                  item_id: v.itemId,
                  event_id: eventId,
                  user_id: userId!,
                  body: v.body,
                  is_purchased: false,
                  is_personal: !!v.isPersonal,
                  personal_amount: null,
                  bill_id: null,
                  created_at: new Date().toISOString(),
                },
              ],
            }
          : c,
      ),
  );
}

export function useDeleteContribution(eventId: string) {
  return useOptimisticPotluck(
    eventId,
    async (id: string) => unwrap(await supabase.from('potluck_contributions').delete().eq('id', id)),
    (cats, id) => cats.map((c) => ({ ...c, contributions: c.contributions.filter((x) => x.id !== id) })),
  );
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
