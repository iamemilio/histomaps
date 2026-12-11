import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeSchema, decode, encode, toPolygons, type Empire } from '../src/lib/change.ts';
import { isSame } from '../src/lib/suggestions.ts';
import { build, startingFields, type Fields, type Session } from '../src/lib/draft.ts';
import { addPoint } from '../src/lib/geometry.ts';
import { dataDir, indexOfRealm, readMap, square } from './helpers.ts';

const index = indexOfRealm('Roman Empire');
const original = readMap(dataDir, 100)[index];
const session: Session = { from: 'Map menu', year: 100, index, original };
const card: Empire = { name: 'Roman Empire', valid: [[-27, 476]], summary: 'Old words.', sources: ['A book'] };
const shape = toPolygons(original.geometry);
const fields = { ...startingFields(session, card), source: 'Tacitus, Annals' };

test('the editor starts from what the map and card already say', () => {
  assert.equal(fields.name, 'Roman Empire');
  assert.equal(fields.summary, 'Old words.');
  assert.deepEqual(fields.years, [{ from: '27', fromBce: true, to: '476', toBce: false }]);
});

test('nothing can be sent until something changes', () => {
  assert.match(build(session, card, fields, shape).missing!, /Change something/);
});

test('a source is required', () => {
  assert.match(build(session, card, { ...fields, summary: 'New words.', source: ' ' }, shape).missing!, /where this comes from/);
});

test('only what changed is sent, and it is valid', () => {
  const { change } = build(session, card, { ...fields, summary: 'New words.' }, shape);
  assert.equal(change!.summary, 'New words.');
  assert.equal(change!.valid, undefined);
  assert.equal(change!.shape, undefined);
  changeSchema.parse(change);
});

test('years are sent with BCE as negative numbers', () => {
  const years = [{ from: '31', fromBce: true, to: '476', toBce: false }];
  assert.deepEqual(build(session, card, { ...fields, years }, shape).change!.valid, [[-31, 476]]);
});

test('half-filled or backwards years are caught', () => {
  const row = { from: '100', fromBce: false, to: '', toBce: false };
  assert.match(build(session, card, { ...fields, years: [row] }, shape).missing!, /both years/);
  assert.match(build(session, card, { ...fields, years: [{ ...row, to: '50' }] }, shape).missing!, /after its end/);
});

test('a missing realm needs a border, then a name', () => {
  const adding: Session = { from: 'Map menu', year: 100 };
  const empty = { ...startingFields(adding), source: 'A book' };
  assert.match(build(adding, undefined, empty).missing!, /Draw the border/);
  assert.match(build(adding, undefined, empty, square()).missing!, /name/);
  const { change } = build(adding, undefined, { ...empty, name: 'Newland' }, square());
  assert.equal(change!.target, undefined);
  assert.deepEqual(change!.shape, { polygons: square() });
});

/** The outline with a point added half way along its longest edge, as grabbing the line there does. */
function pointOnTheLine() {
  const [ring] = shape[0];
  const long = (i: number) => Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
  const at = ring.slice(1).reduce((best, _, i) => (long(i) > long(best) ? i : best), 0);
  const middle: [number, number] = [0, 1].map((k) => Math.round((ring[at][k] + ring[at + 1][k]) * 50) / 100) as [number, number];
  return addPoint(shape, { piece: 0, ring: 0, at, isNew: true, point: middle }).shape;
}

const empty: [string, Partial<Fields>, typeof shape?][] = [
  ['a space after the name', { name: 'Roman Empire ' }],
  ['a doubled space in the name', { name: 'Roman  Empire' }],
  ['a space in an empty ruled by', { partOf: ' ' }],
  ['a space after the description', { summary: 'Old words. ' }],
  ['a line break in the description, which the card does not show', { summary: 'Old\nwords.' }],
  ['a year retyped with a zero', { years: [{ from: '027', fromBce: true, to: '476', toBce: false }] }],
  ['a point added on the line', {}, pointOnTheLine()],
];
for (const [what, typed, drawn] of empty) {
  test(`nothing is sent for ${what}`, () => {
    const made = build(session, card, { ...fields, ...typed }, drawn ?? shape);
    assert.match(made.missing!, /Change something/);
    assert.equal(made.change, undefined);
  });
}

test('stray spacing in one field does not become a change beside a real one', () => {
  const { change } = build(session, card, { ...fields, name: 'Roman Empire ', summary: 'New words.' }, shape);
  assert.equal(change!.name, 'Roman Empire');
  assert.deepEqual(change!.was, { summary: 'Old words.' });
});

test('a small move of the border that can be seen is still a change', () => {
  const nudged = structuredClone(pointOnTheLine());
  const [ring] = nudged[0];
  const kept = new Set(shape[0][0].map(String));
  const at = ring.findIndex((point) => !kept.has(String(point)));
  ring[at] = [ring[at][0], Math.round((ring[at][1] + 0.1) * 100) / 100];
  assert.ok(build(session, card, fields, nudged).change?.shape);
});

test('what was sent is recognised as the same suggestion when it is read back', async () => {
  const { change } = build(session, card, { ...fields, summary: 'New words.' }, shape);
  assert.ok(isSame(await decode(await encode(change!)), change!));
});

test('years the bot could not read are caught before sending', () => {
  const row = { from: '1', fromBce: false, to: '5', toBce: false };
  assert.match(build(session, card, { ...fields, years: [{ ...row, to: '9999' }] }, shape).missing!, /2100/);
  assert.match(build(session, card, { ...fields, years: Array(9).fill(row) }, shape).missing!, /8 rows/);
});
