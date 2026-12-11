import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Polygons } from '../src/lib/change.ts';
import { changedAreas, prepareLand, trimToLand } from '../src/lib/geometry.ts';

const box = (left: number, right: number): Polygons => [[[[left, 0], [right, 0], [right, 10], [left, 10], [left, 0]]]];
const across = (shape: Polygons) => shape.flatMap(([outline]) => outline.map(([x]) => x)).sort((a, b) => a - b);

test('a moved border shows what was gained and what was lost', () => {
  const { added, removed } = changedAreas(box(0, 10), box(2, 12));
  assert.deepEqual([across(added)[0], across(added).at(-1)], [10, 12]);
  assert.deepEqual([across(removed)[0], across(removed).at(-1)], [0, 2]);
});

test('an unchanged border shows nothing, and a new realm is all gain', () => {
  assert.deepEqual(changedAreas(box(0, 10), box(0, 10)), { added: [], removed: [] });
  assert.deepEqual(changedAreas(undefined, box(0, 10)), { added: box(0, 10), removed: [] });
});

test('a realm that goes is all loss', () => {
  assert.deepEqual(changedAreas(box(0, 10), []), { added: [], removed: box(0, 10) });
});

test('a small edit is not hidden', () => {
  const { added } = changedAreas(box(0, 10), box(0, 10.01));
  assert.equal(added.length, 1);
});

// suggestion #1 left a line over the sea: a sliver that rounding to the map's precision flattened
test('trimming leaves no hairline', () => {
  const land = prepareLand([box(0, 10)]);
  const sliver: Polygons = [[[[2, 2], [14, 2], [14, 4], [6, 4], [6, 6], [8, 8], [7, 7.001], [2, 6], [2, 2]]]];
  const points = trimToLand(sliver, land)!.flat(2).map(String);
  assert.ok(points.includes('6,6'));
  assert.ok(!points.includes('8,8'), `the tip of the hairline is still there: ${points.join(' ')}`);
});
