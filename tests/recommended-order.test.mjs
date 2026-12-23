// Home's Recommended rail: the user's county first, a nationwide fallback, never empty while events exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countyFromCity, rankRecommended } from '../src/features/recommended-order.ts';

const ev = (id, county, starts, is_featured = false, extra = {}) => ({ id, county, starts_at: starts, is_featured, ...extra });
const noMap = () => null;
const ids = (r) => r.map((x) => `${x.event.id}${x.nationwide ? '*' : ''}`);

const events = [
  ev('cluj-fest', 'Cluj', '2027-07-10T18:00:00Z', true),
  ev('mamaia', 'Constanța', '2027-07-05T20:00:00Z'),
  ev('vama', 'Constanța', '2027-07-01T20:00:00Z'),
  ev('neversea', 'Constanța', '2027-07-08T18:00:00Z', true),
  ev('iasi-club', 'Iași', '2027-07-02T20:00:00Z'),
];

test('my county first (featured, then soonest), then featured from elsewhere marked nationwide', () => {
  assert.deepEqual(ids(rankRecommended(events, 'Constanta', noMap)), ['neversea', 'vama', 'mamaia', 'cluj-fest*']);
});

test('nothing in my county: everything else, featured first, all marked nationwide', () => {
  assert.deepEqual(ids(rankRecommended(events, 'Brașov', noMap)), ['neversea*', 'cluj-fest*', 'vama*', 'iasi-club*', 'mamaia*']);
});

test('county unknown: featured first, then soonest, nothing marked', () => {
  assert.deepEqual(ids(rankRecommended(events, null, noMap)), ['neversea', 'cluj-fest', 'vama', 'iasi-club', 'mamaia']);
});

test('an older event without a county is placed by its map point', () => {
  const old = [ev('old', null, '2027-07-01T20:00:00Z', false, { lat: 44.2, lng: 28.6 })];
  assert.deepEqual(ids(rankRecommended(old, 'Constanța', () => 'Constanța')), ['old']);
});

test('no official events at all: an empty rail (Home hides it)', () => {
  assert.deepEqual(rankRecommended([], 'Constanța', noMap), []);
});

test('county from a profile city', () => {
  const names = ['Cluj', 'Constanța', 'București'];
  assert.equal(countyFromCity('Cluj-Napoca', names), 'Cluj');
  assert.equal(countyFromCity('bucuresti', names), 'București');
  assert.equal(countyFromCity('Mamaia', names), null);
});
