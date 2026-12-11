import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Change, Empire, Realm } from '../src/lib/change.ts';
import { cardRows } from '../src/lib/compare.ts';

const cards = new Map<string, Empire>([['Rome', { name: 'Rome', summary: 'Old words.', valid: [[-27, 476]], sources: [] }]]);
const original = { type: 'Feature', properties: { name: 'Rome' }, geometry: { type: 'Polygon', coordinates: [] } } as unknown as Realm;
const edit: Change = { v: 1, year: 100, target: { index: 0, name: 'Rome', hash: 'x' }, name: 'Rome', partOf: '', source: 'A book', credit: '' };
const changed = (change: Change, shape?: Realm) => cardRows(change, shape, cards).filter((row) => row.before !== row.after);

test('only the fields a suggestion touches differ', () => {
  assert.deepEqual(changed(edit, original), []);
  assert.deepEqual(changed({ ...edit, summary: 'New words.' }, original), [{ label: 'Description', before: 'Old words.', after: 'New words.' }]);
  assert.deepEqual(changed({ ...edit, partOf: 'Persia' }, original), [{ label: 'Ruled by', before: '', after: 'Persia' }]);
  assert.deepEqual(changed({ ...edit, valid: [] }, original), [{ label: 'Existed', before: '27 BCE to 476 CE', after: '' }]);
});

test('a new realm has nothing before', () => {
  const rows = cardRows({ ...edit, target: undefined, name: 'Atlantis', summary: 'Sank.' }, undefined, cards);
  assert.deepEqual(rows, [
    { label: 'Name', before: '', after: 'Atlantis' },
    { label: 'Description', before: '', after: 'Sank.' },
  ]);
});
