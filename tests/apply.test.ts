import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { STALE, toPolygons, type Change, type Point } from '../src/lib/change.ts';
import { applySuggestion } from '../scripts/apply-suggestion.ts';
import { copyOfData, editOf, indexOfRealm, readMap, square } from './helpers.ts';

const rome = indexOfRealm('Roman Empire');
const lines = (folder: string) => readFileSync(join(folder, 'borders', '100.geojson'), 'utf8').split('\n');
const card = (folder: string, file: string) => JSON.parse(readFileSync(join(folder, 'empires', file), 'utf8'));
const validate = (folder: string) =>
  execFileSync('node', [fileURLToPath(new URL('../scripts/validate-data.mjs', import.meta.url)), folder], { stdio: 'pipe' });
const adding = (name: string): Change => ({ v: 1, year: 100, name, partOf: '', shape: { polygons: square(10, 10) }, source: 'A book', credit: 'Sam' });

test('a border edit changes exactly one line of the map', () => {
  const folder = copyOfData();
  const before = lines(folder);
  const after = structuredClone(toPolygons(readMap(folder, 100)[rome].geometry));
  const point: Point = [after[0][0][3][0] + 0.5, after[0][0][3][1]];
  after[0][0][3] = point;
  applySuggestion(folder, editOf(rome, {}, after));

  const changed = lines(folder).filter((line, i) => line !== before[i]);
  assert.equal(lines(folder).length, before.length);
  assert.equal(changed.length, 1);
  assert.deepEqual(toPolygons(readMap(folder, 100)[rome].geometry)[0][0][3], point);
  validate(folder);
});

test('a new realm is added at the end, with a card of its own', () => {
  const folder = copyOfData();
  const before = readMap(folder, 100);
  applySuggestion(folder, adding('Kingdom of Newland'));

  const after = readMap(folder, 100);
  assert.equal(after.length, before.length + 1);
  assert.deepEqual(after.slice(0, -1), before);
  assert.equal(after.at(-1)!.properties.name, 'Kingdom of Newland');
  assert.deepEqual(card(folder, 'kingdom-of-newland.json'), { name: 'Kingdom of Newland', sources: ['A book (100 CE map, added by Sam)'] });
  validate(folder);
});

test('names with no Latin letters still get a file', () => {
  const folder = copyOfData();
  const count = readdirSync(join(folder, 'empires')).length;
  applySuggestion(folder, adding('高句麗'));
  applySuggestion(folder, adding('百済'));
  assert.equal(readdirSync(join(folder, 'empires')).length, count + 2);
  validate(folder);
});

test('two names that make the same file name do not overwrite each other', () => {
  const folder = copyOfData();
  applySuggestion(folder, adding('New-Land'));
  applySuggestion(folder, adding('New Land'));
  assert.equal(card(folder, 'new-land.json').name, 'New-Land');
  assert.equal(card(folder, 'new-land-2.json').name, 'New Land');
});

test('an existing card is updated rather than copied', () => {
  const folder = copyOfData();
  const index = indexOfRealm('Byzantine Empire');
  const change = adding('Byzantine Empire');
  const count = readdirSync(join(folder, 'empires')).length;
  applySuggestion(folder, index < 0 ? change : editOf(index, { summary: 'Rome in the east.' }));
  assert.equal(readdirSync(join(folder, 'empires')).length, count);
  assert.equal(card(folder, 'byzantine-empire.json').sources.length, 2);
});

test('an edit made against an old shape writes nothing', () => {
  const folder = copyOfData();
  const change = editOf(rome, { summary: 'x' });
  change.target!.hash = '0';
  const before = lines(folder);
  assert.throws(() => applySuggestion(folder, change), { message: STALE });
  assert.deepEqual(lines(folder), before);
});

test('a year with no map is refused', () => {
  assert.throws(() => applySuggestion(copyOfData(), { ...adding('X'), year: 1234 }), /no map/);
});

test('a map checked out with Windows line ends is still written', () => {
  const folder = copyOfData();
  const path = join(folder, 'borders', '100.geojson');
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll('\n', '\r\n'));
  applySuggestion(folder, editOf(rome, { name: 'Rome' }));
  assert.equal(readMap(folder, 100)[rome].properties.name, 'Rome');
});

test('a realm drawn over the sea is refused', () => {
  const folder = copyOfData();
  const change = { ...adding('Atlantis'), shape: { polygons: square(-35, 30) } };
  assert.throws(() => applySuggestion(folder, change), /open water/);
});

test('renaming a realm carries its description, years and sources over', () => {
  const folder = copyOfData();
  const old = { name: 'Roman Empire', summary: 'A description.', valid: [[-27, 476]], sources: ['Old book'] };
  for (const file of readdirSync(join(folder, 'empires'))) {
    if (card(folder, file).name === old.name) writeFileSync(join(folder, 'empires', file), '{"name":"Someone else","sources":[]}');
  }
  writeFileSync(join(folder, 'empires', 'probe.json'), JSON.stringify(old));
  applySuggestion(folder, editOf(rome, { name: 'Rome', was: {} }));

  assert.deepEqual(card(folder, 'rome.json'), { ...old, name: 'Rome', sources: ['Old book', 'A book, page 1 (100 CE map)'] });
  validate(folder);
});
