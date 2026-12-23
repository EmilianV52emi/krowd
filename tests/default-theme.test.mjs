// The design for someone who never picked one: Christmas 1 Dec – 7 Jan, Minimalist otherwise.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getDefaultTheme } from '../src/theme/default-theme.ts';

test('23 December → Christmas', () => {
  assert.equal(getDefaultTheme(new Date(2026, 11, 23)), 'christmas-cozy');
});

test('10 January → Minimalist', () => {
  assert.equal(getDefaultTheme(new Date(2027, 0, 10)), 'minimalist');
});

test('the window is inclusive: 1 December and 7 January are Christmas, 30 Nov and 8 Jan are not', () => {
  assert.equal(getDefaultTheme(new Date(2026, 11, 1)), 'christmas-cozy');
  assert.equal(getDefaultTheme(new Date(2027, 0, 7, 23, 59)), 'christmas-cozy');
  assert.equal(getDefaultTheme(new Date(2026, 10, 30)), 'minimalist');
  assert.equal(getDefaultTheme(new Date(2027, 0, 8)), 'minimalist');
});
