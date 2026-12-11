import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { toPolygons, type Point, type Polygons } from '../src/lib/change.ts';
import { addPoint, crossings, grip, keepOnLand, movePoint, openWater, prepareLand, removePoint, tidy, trimToLand } from '../src/lib/geometry.ts';
import { dataDir, readMap, square } from './helpers.ts';

// ten screen pixels to a degree
const screen = ([x, y]: Point): Point => [x * 10, y * 10];
const ring = (shape: Polygons) => shape[0][0];

test('pressing near a corner takes that point', () => {
  const held = grip(square(), [22, 1], screen, 8)!;
  assert.deepEqual([held.isNew, held.at, held.point], [false, 1, [2, 0]]);
});

test('pressing on the line between corners makes a point there', () => {
  const held = grip(square(), [10, 3], screen, 8)!;
  assert.deepEqual([held.isNew, held.at, held.point], [true, 0, [1, 0]]);
  assert.deepEqual(ring(addPoint(square(), held).shape), [[0, 0], [1, 0], [2, 0], [2, 2], [0, 2], [0, 0]]);
});

test('pressing away from the line takes nothing', () => {
  assert.equal(grip(square(), [10, 10], screen, 8), undefined);
});

test('moving the first point also moves the one that closes the ring', () => {
  const moved = movePoint(square(), grip(square(), [0, 0], screen, 8)!, [-1, -1]);
  assert.deepEqual(ring(moved)[0], [-1, -1]);
  assert.deepEqual(ring(moved).at(-1), [-1, -1]);
});

test('copies of a point stacked in the data move together', () => {
  const doubled: Polygons = [[[[0, 0], [2, 0], [2, 0], [2, 2], [0, 0]]]];
  const moved = movePoint(doubled, grip(doubled, [20, 0], screen, 8)!, [3, 0]);
  assert.deepEqual(ring(moved), [[0, 0], [3, 0], [3, 0], [2, 2], [0, 0]]);
});

test('dragging leaves the original shape alone', () => {
  const shape = square();
  movePoint(shape, grip(shape, [0, 0], screen, 8)!, [-1, -1]);
  assert.deepEqual(shape, square());
});

test('a point can be removed while a triangle remains', () => {
  const three = removePoint(square(), grip(square(), [20, 0], screen, 8)!)!;
  assert.deepEqual(ring(three), [[0, 0], [2, 2], [0, 2], [0, 0]]);
  assert.equal(removePoint(three, grip(three, [0, 0], screen, 8)!), undefined);
});

test('a point on land stays where it is put, and one at sea goes to the coast', () => {
  const land = prepareLand([square(), square(10, 0)]);
  assert.deepEqual(keepOnLand([1, 1], land), [1, 1]);
  assert.deepEqual(keepOnLand([11, 1], land), [11, 1]);
  assert.deepEqual(keepOnLand([4, 1], land), [2, 1]);
  assert.deepEqual(keepOnLand([8, 1], land), [10, 1]);
});

test('a hole in a shape counts as sea', () => {
  const ringed: Polygons = [[square(0, 0, 10)[0][0], square(4, 4, 2)[0][0]]];
  assert.deepEqual(keepOnLand([5, 4.5], prepareLand([ringed])), [5, 4]);
});

test('on the real map, mid-Mediterranean is sea and Rome is land', () => {
  const land = prepareLand(readMap(dataDir, 100).map((f) => toPolygons(f.geometry)));
  assert.deepEqual(keepOnLand([12.5, 41.9], land), [12.5, 41.9]);
  assert.notDeepEqual(tidy(keepOnLand([18, 35], land)), [18, 35]);
});

const box = (x0: number, y0: number, x1: number, y1: number): Polygons => [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]];
const extent = (shape: Polygons) => {
  const points = shape.flat(2);
  return [Math.min(...points.map(([x]) => x)), Math.max(...points.map(([x]) => x))];
};
// two squares of land with sea between and around them
const islands = prepareLand([square(0, 0, 4), square(10, 0, 4)]);

test('a shape wholly on land is left exactly as it was', () => {
  const shape = square(1, 1);
  assert.equal(trimToLand(shape, islands), shape);
});

test('only the land inside the points is kept', () => {
  const trimmed = trimToLand(box(2, 1, 8, 3), islands)!;
  assert.deepEqual(extent(trimmed), [2, 4]);
  assert.deepEqual(openWater(trimmed, islands), []);
});

test('points around two landmasses give a piece on each', () => {
  const trimmed = trimToLand(box(-2, 1, 16, 3), islands)!;
  assert.equal(trimmed.length, 2);
  assert.deepEqual(extent(trimmed), [0, 14]);
});

test('points that hold no land give nothing', () => {
  assert.equal(trimToLand(box(5, 1, 9, 3), islands), undefined);
});

test('a hairline gap between two shapes is not water', () => {
  const gapped = prepareLand([square(0, 0, 4), square(4.01, 0, 4)]);
  const shape = box(2, 1, 6, 3);
  assert.equal(trimToLand(shape, gapped), shape);
});

test('trimming a drag keeps the untouched points where they were in the list', () => {
  const shape: Polygons = [[[[1, 1], [3, 1], [6, 2], [3, 3], [1, 3], [1, 1]]]];
  const [[ring]] = trimToLand(shape, islands)!;
  assert.deepEqual(ring[0], [1, 1]);
  assert.deepEqual(ring[1], [3, 1]);
});

test('clipping works on every real map', () => {
  for (const file of readdirSync(`${dataDir}borders`)) {
    const land = prepareLand(readMap(dataDir, Number(file.replace('.geojson', ''))).map((f) => toPolygons(f.geometry)));
    // southern Europe, with a lot of coast
    const trimmed = trimToLand(box(-10, 30, 40, 50), land);
    assert.ok(trimmed, file);
    assert.deepEqual(openWater(trimmed, land), [], file);
    assert.equal(trimToLand(box(-40, 20, -30, 30), land), undefined, `${file}: mid-Atlantic`);
  }
});

test('an outline that cuts across itself is noticed', () => {
  assert.equal(crossings(square()[0]), 0);
  assert.equal(crossings([[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]]), 1);
  // touching at a point, or stacked points as in the data, is not crossing
  assert.equal(crossings([[[0, 0], [2, 0], [2, 0], [1, 0], [1, 2], [0, 0]]]), 0);
});

test('trimming leaves no hairlines behind', () => {
  const shape: Polygons = [[[[1, 1], [3, 1], [9, 1], [3, 1], [6, 2], [3, 3], [1, 3], [1, 1]]]];
  const trimmed = trimToLand(shape, islands)!;
  const [[ring]] = trimmed;
  const open = ring.slice(0, -1);
  assert.ok(open.every((_, i) => String(open[(i + open.length - 1) % open.length]) !== String(open[(i + 1) % open.length])));
});
