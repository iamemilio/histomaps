import { reportLink } from '../src/lib/report.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  applyToCard,
  applyToMap,
  changeInIssue,
  decode,
  diffShape,
  encode,
  fingerprint,
  issueLink,
  STALE,
  toPolygons,
  type Change,
  type Point,
  type Polygons,
  type Realm,
} from '../src/lib/change.ts';

const features: Realm[] = JSON.parse(readFileSync(new URL('./fixtures/data/borders/100.geojson', import.meta.url), 'utf8')).features;
const biggest = features.reduce(
  (best, f, i) => (JSON.stringify(f.geometry).length > JSON.stringify(features[best].geometry).length ? i : best),
  0,
);

const copy = (shape: Polygons): Polygons => structuredClone(shape);

function edit(after: Polygons, index = biggest): Change {
  const old = features[index];
  const before = toPolygons(old.geometry);
  return {
    v: 1,
    year: 100,
    target: { index, name: old.properties.name, hash: fingerprint(before) },
    name: old.properties.name || 'Somewhere',
    partOf: '',
    shape: diffShape(before, after),
    source: 'A book, page 1',
    credit: '',
  };
}

/** Moves two far-apart points, removes one and adds one. */
function tweaked() {
  const after = copy(toPolygons(features[biggest].geometry));
  const ring = after.flat().sort((a, b) => b.length - a.length)[0];
  const nudge = (i: number): Point => [ring[i][0] + 0.05, ring[i][1]];
  ring[2] = nudge(2);
  ring[ring.length - 4] = nudge(ring.length - 4);
  ring.splice(Math.floor(ring.length / 2), 1);
  ring.splice(5, 0, nudge(5));
  return after;
}

test('a border edit comes out the other side as it went in', async () => {
  const after = tweaked();
  const sent = await decode(await encode(edit(after)));
  assert.deepEqual(toPolygons(applyToMap(features, sent).feature.geometry), after);
});

test('only the points that changed are sent', () => {
  const change = edit(tweaked());
  assert.ok(change.shape && 'splices' in change.shape);
  const sent = change.shape.splices.reduce((n, [, , , , add]) => n + add.length, 0);
  assert.ok(sent < 10, `sent ${sent} points`);
});

test('a small edit to the largest shape fits in a link', async () => {
  const { url, paste } = await issueLink(edit(tweaked()), 'Map menu');
  assert.equal(paste, undefined);
  assert.ok(url.length < 7500);
});

test('an unchanged border sends nothing', () => {
  assert.equal(diffShape(toPolygons(features[biggest].geometry), copy(toPolygons(features[biggest].geometry))), undefined);
});

test('an edit made against an older shape is refused', () => {
  const change = edit(tweaked());
  const moved = features.map((f, i) => (i === biggest ? features[(biggest + 1) % features.length] : f));
  assert.throws(() => applyToMap(moved, change), { message: STALE });
});

test('a new realm needs a border', () => {
  const change: Change = { v: 1, year: 100, name: 'New', partOf: '', source: 'A book', credit: '' };
  assert.throws(() => applyToMap(features, change), /needs a drawn border/);
});

test('a card keeps its old sources and gains the new one', () => {
  const change: Change = { v: 1, year: 100, name: 'Rome', partOf: '', source: 'New book', credit: 'Sam', summary: 'Big.', valid: [[-27, 476]] };
  assert.deepEqual(applyToCard({ name: 'Rome', sources: ['Old book'] }, change), {
    name: 'Rome',
    sources: ['Old book', 'New book (100 CE map, added by Sam)'],
    summary: 'Big.',
    valid: [[-27, 476]],
  });
});

test('hostile or broken data is rejected', async () => {
  await assert.rejects(decode('{"v":1}'));
  await assert.rejects(decode(JSON.stringify({ ...edit(tweaked()), extra: true })));
  await assert.rejects(decode(JSON.stringify({ ...edit(tweaked()), name: 'a\nb' })));
  assert.throws(() => changeInIssue('nothing here'));
});

test('change data is read from an issue made by the form', () => {
  assert.equal(changeInIssue('### What changed\n\nx\n\n### Change data\n\n```text\n{"a":1}\n```\n'), '{"a":1}');
});

test('a large change is packed, and one too long for a link is pasted instead', async () => {
  const ring: Point[] = Array.from({ length: 3000 }, (_, i) => [Math.round(Math.sin(i * 12.9) * 17000) / 100, Math.round(Math.cos(i * 78.2) * 8000) / 100]);
  const change: Change = { v: 1, year: 100, name: 'Big', partOf: '', shape: { polygons: [[[...ring, ring[0]]]] }, source: 'A book', credit: '' };
  const { url, paste } = await issueLink(change, 'Map menu');
  assert.ok(url.length < 7500);
  assert.ok(paste!.startsWith('z:'));
  assert.deepEqual(await decode(paste!), change);
});

test('packed data that unpacks to something enormous is refused', async () => {
  const bomb = new Blob(['a'.repeat(5_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const packed = Buffer.from(await new Response(bomb).arrayBuffer()).toString('base64');
  await assert.rejects(decode(`z:${packed}`), /too large/);
});

test('a piece split off is sent on its own, not the whole realm', () => {
  const before = toPolygons(features[biggest].geometry);
  const island: Polygons[number] = [[[30, 0], [31, 0], [31, 1], [30, 0]]];
  const change = edit([...copy(before), island]);
  assert.deepEqual(change.shape, { splices: [], add: [island] });
  assert.ok(JSON.stringify(change).length < 400);
});

test('a suggestion and a report both say which part of the app they came from', async () => {
  const { url } = await issueLink(edit(tweaked()), 'Realm card');
  assert.match(new URL(url).searchParams.get('what')!, /^\*\*Sent from:\*\* Realm card$/m);
  const report = new URL(reportLink('Han, 100 CE', 'Side menu')).searchParams;
  assert.equal(report.get('from'), 'Side menu');
  assert.equal(report.get('where'), 'Han, 100 CE');
});
