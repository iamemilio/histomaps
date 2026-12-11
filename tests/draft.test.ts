import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeSchema, toPolygons, type Empire } from '../src/lib/change.ts';
import { build, startingFields, type Session } from '../src/lib/draft.ts';
import { dataDir, indexOfRealm, readMap, square } from './helpers.ts';

const index = indexOfRealm('Roman Empire');
const original = readMap(dataDir, 100)[index];
const session: Session = { year: 100, index, original };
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
  const adding: Session = { year: 100 };
  const empty = { ...startingFields(adding), source: 'A book' };
  assert.match(build(adding, undefined, empty).missing!, /Draw the border/);
  assert.match(build(adding, undefined, empty, square()).missing!, /name/);
  const { change } = build(adding, undefined, { ...empty, name: 'Newland' }, square());
  assert.equal(change!.target, undefined);
  assert.deepEqual(change!.shape, { polygons: square() });
});
