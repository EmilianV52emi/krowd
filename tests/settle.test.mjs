// Unit tests for the split-bill maths. Node 24 strips the types from the .ts import.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { netDebts, rawDebts, settle, sharedPart, sharesOf } from '../src/features/settle.ts';

const bill = (id, paid_by, total_amount, personal_total = 0) => ({ id, paid_by, total_amount, personal_total });
const line = (id, user_id, bill_id, personal_amount, body = id) => ({ id, user_id, bill_id, personal_amount, body });

test('personal lines come off the receipt before it is shared', () => {
  assert.deepEqual(sharedPart(bill('b', 'A', 155, 30), 2), { shared: 125, perPerson: 62.5 });
});

test('the shared part never goes negative', () => {
  assert.deepEqual(sharedPart(bill('b', 'A', 20, 30), 2), { shared: 0, perPerson: 0 });
});

test('shared + own personal, owed to whoever paid', () => {
  const bills = [bill('b', 'A', 155, 30)];
  const lines = [line('cig', 'C', 'b', 30, 'cigarettes')];
  assert.deepEqual(settle(bills, lines, ['A', 'C']), [{ from: 'C', to: 'A', amount: 92.5 }]);
  assert.deepEqual(sharesOf('C', bills, lines, ['A', 'C']), [
    { billId: 'b', to: 'A', shared: 62.5, personal: [{ id: 'cig', body: 'cigarettes', amount: 30 }], total: 92.5 },
  ]);
});

test('the payer owes nobody for their own receipt', () => {
  assert.deepEqual(sharesOf('A', [bill('b', 'A', 100)], [], ['A', 'B']), []);
  assert.deepEqual(settle([bill('b', 'A', 100)], [line('x', 'A', 'b', 10)], ['A', 'B']), [{ from: 'B', to: 'A', amount: 50 }]);
});

test('someone not going pays only their personal lines', () => {
  const debts = settle([bill('b', 'A', 110, 10)], [line('x', 'M', 'b', 10)], ['A', 'B']);
  assert.deepEqual(debts, [
    { from: 'B', to: 'A', amount: 50 },
    { from: 'M', to: 'A', amount: 10 },
  ]);
});

test('opposite debts cancel out across receipts', () => {
  assert.deepEqual(
    netDebts([
      { from: 'A', to: 'B', amount: 90 },
      { from: 'B', to: 'A', amount: 40 },
    ]),
    [{ from: 'A', to: 'B', amount: 50 }],
  );
  assert.deepEqual(netDebts([{ from: 'A', to: 'B', amount: 40 }, { from: 'B', to: 'A', amount: 40 }]), []);
});

test('two shops, two payers, three people', () => {
  // Carrefour 180 paid by A, petrol station 60 paid by B; everyone going.
  const bills = [bill('c', 'A', 180), bill('p', 'B', 60)];
  const debts = settle(bills, [], ['A', 'B', 'C']);
  assert.deepEqual(debts, [
    { from: 'C', to: 'A', amount: 60 },
    { from: 'B', to: 'A', amount: 40 },
    { from: 'C', to: 'B', amount: 20 },
  ]);
});

test('cents stay exact', () => {
  assert.equal(sharedPart(bill('b', 'A', 100), 3).perPerson, 33.33);
  const raw = rawDebts([bill('b', 'A', 0.1 + 0.2)], [], ['A', 'B']);
  assert.deepEqual(raw, [{ from: 'B', to: 'A', amount: 0.15 }]);
});

test('unpriced or unassigned personal lines are ignored', () => {
  const lines = [line('x', 'B', null, 10), line('y', 'B', 'b', null), line('z', 'B', 'b', 0)];
  assert.deepEqual(settle([bill('b', 'A', 100)], lines, ['A', 'B']), [{ from: 'B', to: 'A', amount: 50 }]);
});
