import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { localeTag } from '@/lib/i18n';
import { uploadReceipt, type Photo } from '@/lib/photos';
import { supabase, unwrap } from '@/lib/supabase';
import type { EventBill } from '@/lib/types';

const BILL_COLUMNS = 'event_id, total_amount, currency, split_count, receipt_path, shopper_id, updated_at';

/** The party's bill for its split-bill categories; null until the host fills something in. */
export function useBill(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['bill', eventId],
    enabled,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('event_bills')
          .select(BILL_COLUMNS)
          .eq('event_id', eventId)
          .maybeSingle(),
      ) as EventBill | null,
  });
}

type BillPatch = Partial<Pick<EventBill, 'total_amount' | 'split_count' | 'receipt_path' | 'currency' | 'shopper_id'>>;

/**
 * Update first: the shopper may change the bill but not create it, and Postgres
 * checks an upsert against the insert policy even when the row exists.
 * Only the host ever gets to the insert.
 */
async function upsertBill(eventId: string, patch: BillPatch) {
  const updated = unwrap(
    await supabase.from('event_bills').update(patch).eq('event_id', eventId).select(BILL_COLUMNS).maybeSingle(),
  ) as EventBill | null;
  if (updated) return updated;
  return unwrap(
    await supabase
      .from('event_bills')
      .upsert({ event_id: eventId, ...patch }, { onConflict: 'event_id' })
      .select(BILL_COLUMNS)
      .single(),
  ) as EventBill;
}

function useBillCache(eventId: string) {
  const qc = useQueryClient();
  return (bill: EventBill) => qc.setQueryData(['bill', eventId], bill);
}

/** Host or shopper: total and how many people share it. Host only: who's the shopper. */
export function useSaveBill(eventId: string) {
  const onSuccess = useBillCache(eventId);
  return useMutation({ mutationFn: (patch: BillPatch) => upsertBill(eventId, patch), onSuccess });
}

/** Host or shopper: uploads a new receipt photo, then drops the one it replaces. */
export function useUploadReceipt(eventId: string) {
  const onSuccess = useBillCache(eventId);
  return useMutation({
    mutationFn: async ({ photo, previous }: { photo: Photo; previous: string | null }) => {
      const path = await uploadReceipt(eventId, photo);
      const bill = await upsertBill(eventId, { receipt_path: path });
      if (previous && previous !== path) await supabase.storage.from('receipts').remove([previous]);
      return bill;
    },
    onSuccess,
  });
}

export function useRemoveReceipt(eventId: string) {
  const onSuccess = useBillCache(eventId);
  return useMutation({
    mutationFn: async (path: string) => {
      const bill = await upsertBill(eventId, { receipt_path: null });
      await supabase.storage.from('receipts').remove([path]);
      return bill;
    },
    onSuccess,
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

/** Cents-exact share per person, rounded half-up to 2 decimals; null when there's nothing to split. */
export function perPerson(total: number | null | undefined, people: number) {
  if (total == null || !Number.isFinite(total) || total <= 0 || people < 1) return null;
  return Math.round((Math.round(total * 100) / people)) / 100;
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
