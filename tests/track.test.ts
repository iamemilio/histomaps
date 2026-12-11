import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dragged, slide, stopWidth } from '../src/lib/track.ts';

const count = 35;

test('on a phone, stops stay big enough to press and the track runs off screen', () => {
  const stop = stopWidth(270, count);
  assert.equal(stop, 52);
  assert.ok(stop * count > 270);
});

test('on a very wide screen every stop fits and nothing slides', () => {
  const stop = stopWidth(3000, count);
  assert.equal(stop * count, 3000);
  assert.equal(slide(count - 1, stop, count, 3000), 0);
});

test('the marker travels to the middle, stays there, then travels to the end', () => {
  const view = 270;
  const stop = stopWidth(view, count);
  const marker = (index: number) => (index + 0.5) * stop - slide(index, stop, count, view);
  assert.equal(marker(0), stop / 2);
  assert.equal(marker(1), stop * 1.5);
  for (const index of [3, 17, 31]) assert.equal(marker(index), view / 2);
  assert.equal(marker(count - 1), view - stop / 2);
});

test('dragging moves one stop per stop width, and stops at the ends', () => {
  assert.equal(dragged(5, 104, 52, count), 7);
  assert.equal(dragged(5, -20, 52, count), 5);
  assert.equal(dragged(5, -5000, 52, count), 0);
  assert.equal(dragged(5, 5000, 52, count), count - 1);
});
