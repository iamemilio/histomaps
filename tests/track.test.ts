import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearest, reveal } from '../src/lib/track.ts';

const count = 35;
const stop = 64;
const view = 640;

test('the wheel rests on whichever year is closest to the needle, and stops at the ends', () => {
  assert.equal(nearest(0, 72, count), 0);
  assert.equal(nearest(72 * 5 + 30, 72, count), 5);
  assert.equal(nearest(72 * 5 + 40, 72, count), 6);
  assert.equal(nearest(-80, 72, count), 0);
  assert.equal(nearest(72 * 99, 72, count), count - 1);
});

test('the strip stays put for a year already in sight, so a click does not move it away', () => {
  assert.equal(reveal(5, stop, count, view, 0), undefined);
});

test('a year out of sight, or at the very edge, is brought to the middle', () => {
  assert.equal(reveal(20, stop, count, view, 0), 20 * stop + stop / 2 - view / 2);
  assert.equal(reveal(9, stop, count, view, 0), 9 * stop + stop / 2 - view / 2);
});

test('the strip never scrolls past either end', () => {
  assert.equal(reveal(0, stop, count, view, 500), 0);
  assert.equal(reveal(count - 1, stop, count, view, 0), count * stop - view);
});
