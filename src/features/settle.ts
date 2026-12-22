/**
 * Who owes whom for a party's receipts. Pure (no imports) so it runs under
 * `node --test` too — see tests/settle.test.mjs.
 *
 * Per receipt: the personal lines on it are paid only by whoever asked for them;
 * the rest is shared by everyone going. Everyone owes the person who paid.
 * Across receipts, debts between two people cancel out (A→B 90, B→A 40 ⇒ A→B 50).
 * All maths in whole cents.
 */

export type SettleBill = {
  id: string;
  paid_by: string;
  total_amount: number;
  /** Sum of the personal lines on this receipt (bill_personal_totals), seen or not. */
  personal_total: number;
};

/** A personal line the viewer is allowed to see. */
export type SettleLine = {
  id: string;
  user_id: string;
  body: string;
  bill_id: string | null;
  personal_amount: number | null;
};

export type Debt = { from: string; to: string; amount: number };

/** What one person owes on one receipt, spelled out. */
export type Share = {
  billId: string;
  to: string;
  shared: number;
  personal: { id: string; body: string; amount: number }[];
  total: number;
};

const toCents = (n: number) => Math.round(n * 100);
const fromCents = (c: number) => c / 100;

/** The shared part of a receipt and each going person's piece of it. */
export function sharedPart(bill: SettleBill, goingCount: number) {
  const shared = Math.max(0, toCents(bill.total_amount) - toCents(bill.personal_total));
  return { shared: fromCents(shared), perPerson: goingCount > 0 ? fromCents(Math.round(shared / goingCount)) : 0 };
}

function linesOn(bill: SettleBill, lines: SettleLine[]) {
  return lines.filter((l) => l.bill_id === bill.id && l.personal_amount != null && l.personal_amount > 0);
}

/** Raw debts, receipt by receipt, before netting. */
export function rawDebts(bills: SettleBill[], lines: SettleLine[], going: string[]): Debt[] {
  const out: Debt[] = [];
  for (const bill of bills) {
    const per = toCents(sharedPart(bill, going.length).perPerson);
    if (per > 0) for (const u of going) if (u !== bill.paid_by) out.push({ from: u, to: bill.paid_by, amount: fromCents(per) });
    for (const l of linesOn(bill, lines)) {
      if (l.user_id !== bill.paid_by) out.push({ from: l.user_id, to: bill.paid_by, amount: l.personal_amount! });
    }
  }
  return out;
}

/** Adds up debts per pair and cancels opposite ones; biggest first. */
export function netDebts(debts: Debt[]): Debt[] {
  const owed = new Map<string, number>();
  const key = (a: string, b: string) => `${a}\u0000${b}`;
  for (const d of debts) {
    if (d.from === d.to) continue;
    owed.set(key(d.from, d.to), (owed.get(key(d.from, d.to)) ?? 0) + toCents(d.amount));
  }
  const out: Debt[] = [];
  const done = new Set<string>();
  for (const [k, cents] of owed) {
    const [a, b] = k.split('\u0000');
    if (done.has(key(b, a))) continue;
    done.add(k);
    const net = cents - (owed.get(key(b, a)) ?? 0);
    if (net > 0) out.push({ from: a, to: b, amount: fromCents(net) });
    else if (net < 0) out.push({ from: b, to: a, amount: fromCents(-net) });
  }
  return out.sort((x, y) => y.amount - x.amount);
}

export function settle(bills: SettleBill[], lines: SettleLine[], going: string[]) {
  return netDebts(rawDebts(bills, lines, going));
}

/** `me`'s receipts, one by one: shared piece + own personal lines. Skips receipts `me` paid. */
export function sharesOf(me: string, bills: SettleBill[], lines: SettleLine[], going: string[]): Share[] {
  const out: Share[] = [];
  for (const bill of bills) {
    if (bill.paid_by === me) continue;
    const shared = going.includes(me) ? sharedPart(bill, going.length).perPerson : 0;
    const personal = linesOn(bill, lines)
      .filter((l) => l.user_id === me)
      .map((l) => ({ id: l.id, body: l.body, amount: l.personal_amount! }));
    const total = fromCents(toCents(shared) + personal.reduce((s, p) => s + toCents(p.amount), 0));
    if (total > 0) out.push({ billId: bill.id, to: bill.paid_by, shared, personal, total });
  }
  return out;
}
