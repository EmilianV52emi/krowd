import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { localeTag } from '@/lib/i18n';
import { uploadReceipt, type Photo } from '@/lib/photos';
import { supabase, unwrap } from '@/lib/supabase';
import type { EventBill } from '@/lib/types';

export const DEFAULT_CURRENCY = 'RON';
const BILL_COLUMNS = 'id, event_id, title, paid_by, total_amount, currency, receipt_path, created_at, updated_at';

export type Bills = {
  bills: EventBill[];
  /** Sum of the personal lines on each receipt — everyone gets it, only some see the lines. */
  personalTotals: Record<string, number>;
};

/** The party's receipts, oldest first, with what's personal on each. */
export function useBills(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['bill', eventId],
    enabled,
    queryFn: async (): Promise<Bills> => {
      const [bills, totals] = await Promise.all([
        supabase.from('event_bills').select(BILL_COLUMNS).eq('event_id', eventId).order('created_at'),
        supabase.rpc('bill_personal_totals', { p_event: eventId }),
      ]);
      const personalTotals: Record<string, number> = {};
      for (const r of (unwrap(totals) ?? []) as { bill_id: string; personal_total: number }[]) {
        personalTotals[r.bill_id] = Number(r.personal_total);
      }
      return {
        bills: ((unwrap(bills) ?? []) as EventBill[]).map((b) => ({ ...b, total_amount: Number(b.total_amount) })),
        personalTotals,
      };
    },
  });
}

export type SaveBill = {
  /** Missing = a new receipt. */
  id?: string;
  title: string | null;
  paid_by: string;
  total_amount: number;
  /** A new photo to upload; `null` = remove the current one; undefined = keep. */
  photo?: Photo | null;
  previousReceipt: string | null;
  /** Personal lines on this receipt: their price, or null to take them off it. */
  prices: { id: string; amount: number | null }[];
};

/** Host or shopper: adds or edits one receipt, its photo and the personal prices on it. */
export function useSaveBill(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SaveBill) => {
      let receipt_path = v.previousReceipt;
      if (v.photo) receipt_path = await uploadReceipt(eventId, v.photo);
      else if (v.photo === null) receipt_path = null;

      const row = { title: v.title, paid_by: v.paid_by, total_amount: v.total_amount, receipt_path };
      const saved = unwrap(
        v.id
          ? await supabase.from('event_bills').update(row).eq('id', v.id).select('id').single()
          : await supabase.from('event_bills').insert({ ...row, event_id: eventId }).select('id').single(),
      ) as { id: string };

      for (const p of v.prices) {
        unwrap(
          await supabase.rpc('set_contribution_price', {
            p_id: p.id,
            p_bill: p.amount == null ? null : saved.id,
            p_amount: p.amount,
          }),
        );
      }
      // Other guests can't see personal lines, so their realtime never hears about the
      // prices; touching the receipt afterwards tells everyone to refetch the sums.
      if (v.prices.length) unwrap(await supabase.from('event_bills').update({ title: v.title }).eq('id', saved.id));

      if (v.previousReceipt && v.previousReceipt !== receipt_path) {
        await supabase.storage.from('receipts').remove([v.previousReceipt]);
      }
      return saved;
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['bill', eventId] });
      qc.invalidateQueries({ queryKey: ['potluck', eventId] });
    },
  });
}

/** Host or whoever paid: removes a receipt; its personal lines lose their price. */
export function useDeleteBill(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (bill: Pick<EventBill, 'id' | 'receipt_path'>) => {
      unwrap(await supabase.from('event_bills').delete().eq('id', bill.id));
      if (bill.receipt_path) await supabase.storage.from('receipts').remove([bill.receipt_path]);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['bill', eventId] });
      qc.invalidateQueries({ queryKey: ['potluck', eventId] });
    },
  });
}

/** The receipts bucket is private: members get a short-lived link. */
export function useReceiptUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['receipt-url', path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path!, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

/** "45,50 RON" / "45.50 RON" — always two decimals. */
export function formatMoney(amount: number, currency: string) {
  const n = new Intl.NumberFormat(localeTag(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `${n} ${currency}`;
}

/** "" → null, "182" / "182,5" / "182.50" → number, anything else → NaN. */
export function parseAmount(s: string) {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(v) ? Number(v) : NaN;
}
