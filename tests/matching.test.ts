// What gets flagged between two suggestions, what each person is told, and whether
// that is true: both are then approved in turn.
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { applySuggestion } from '../scripts/apply-suggestion.ts';
import { STALE, toPolygons, type Change, type Empire, type Polygons } from '../src/lib/change.ts';
import { sideBySide } from '../src/lib/compare.ts';
import { startingFields, build, type Fields, type Session } from '../src/lib/draft.ts';
import { explain, likelyRepeats, looksRepeated, match, rank, similarity, MOST_SHOWN, type Listed, type Match } from '../src/lib/suggestions.ts';
import { copyOfData, dataDir, indexOfRealm, readMap, square } from './helpers.ts';
import { readFileSync, readdirSync } from 'node:fs';

const cards = new Map(
  readdirSync(join(dataDir, 'empires')).map((file) => {
    const card: Empire = JSON.parse(readFileSync(join(dataDir, 'empires', file), 'utf8'));
    return [card.name, card];
  }),
);

/** The suggestion the app would send for these edits to a realm on the 100 CE map. */
function edit(realm: string, change: Partial<Fields>, after?: (before: ReturnType<typeof toPolygons>) => ReturnType<typeof toPolygons>): Change {
  const index = indexOfRealm(realm);
  const original = readMap(dataDir, 100)[index];
  const session: Session = { from: 'Map menu', year: 100, original, index };
  const card = cards.get(realm);
  const shape = toPolygons(original.geometry);
  const made = build(session, card, { ...startingFields(session, card), source: 'A book, page 1', ...change }, after ? after(shape) : shape);
  assert.equal(made.missing, undefined);
  return made.change!;
}

/** A border with a corner cut off. The second point repeats the first, so it goes too. */
const redrawn = (shape: ReturnType<typeof toPolygons>) => {
  const next = structuredClone(shape);
  const ring = next[0][0];
  ring.splice(1, 2);
  return next;
};

const add = (name: string, x = 20, y = 20, extra: Partial<Change> = {}): Change => ({
  v: 1, year: 100, name, partOf: '', shape: { polygons: square(x, y) }, source: 'A book', credit: '', ...extra,
});

const rome = 'Roman Empire';
const words = edit(rome, { summary: 'First words.' });
const ruler = edit(rome, { partOf: 'Persia' });
const border = edit(rome, {}, redrawn);
const renamed = edit(rome, { name: 'Rome' });
const years = edit(rome, { years: [{ from: '27', fromBce: true, to: '500', toBce: false }] });

/** The one already waiting, the new one, and what the new one is told. */
const cases: [string, Change, Change, Match['kind'] | 'silent'][] = [
  ['the same edit, from another source', words, { ...words, source: 'Another book' }, 'same'],
  ['two descriptions', words, edit(rome, { summary: 'Second words.' }), 'clash'],
  ['two borders', border, edit(rome, {}, (shape) => redrawn(redrawn(shape))), 'clash'],
  ['a rename, then anything else', renamed, words, 'clash'],
  ['description after ruled-by', ruler, words, 'apart'],
  ['ruled-by after description', words, ruler, 'apart'],
  ['description after border', border, words, 'apart'],
  ['border after description', words, border, 'apart'],
  ['years after description', words, years, 'apart'],
  ['one new realm, spelled two ways', add('Test Town'), add('Testtown', 60, 20), 'copy'],
  ['accents and capitals', add('Francia'), add('FRÂNCIA', 60, 20), 'copy'],
  ['two names for the same ground', add('Test Town'), add('Testville', 20.5, 20), 'copy'],
  ['a new realm taking the name another is renaming to', renamed, add('Rome'), 'copy'],
  ['a new realm named after one only having its border redrawn', border, add(rome), 'silent'],
  ['unrelated realms', words, edit('Han', { summary: 'Han.' }), 'silent'],
  ['different new realms', add('Test Town'), add('Elsewhere', 60, 20), 'silent'],
  ['neighbours that only touch', add('Test Town'), add('Elsewhere', 21.5, 20), 'silent'],
];

for (const [label, waiting, mine, expected] of cases) {
  test(`${label}: ${expected}`, () => {
    assert.equal(match(mine, waiting)?.kind ?? 'silent', expected);
  });
}

test('the same words on another map are flagged, because every map shares the card', () => {
  assert.equal(match({ ...words, year: 200 }, words)?.kind, 'same');
  assert.equal(match({ ...edit(rome, { summary: 'Other.' }), year: 200 }, words)?.kind, 'clash');
  assert.equal(match({ ...border, year: 200 }, words)?.kind, 'apart');
  // a border on one map says nothing about another
  assert.equal(match({ ...words, year: 200 }, border), undefined);
});

const shown = (mine: Change, waiting: Change) => likelyRepeats(mine, [{ number: 1, body: '', status: 'open', change: waiting }], () => false).length === 1;

/** What the editor shows its user: a repeat, but not a plainly different change. */
const repeated = new Set(['two descriptions', 'two borders']);
for (const [label, waiting, mine, expected] of cases) {
  const expectedShown = expected === 'same' || expected === 'copy' || repeated.has(label);
  test(`${label}: ${expectedShown ? 'shown' : 'not shown'} before sending`, () => {
    assert.equal(shown(mine, waiting), expectedShown);
    const found = match(mine, waiting);
    if (found) assert.equal(looksRepeated(found), expectedShown);
  });
}

test('nothing is listed before anything is changed', () => {
  const index = indexOfRealm(rome);
  const session: Session = { from: 'Map menu', year: 100, original: readMap(dataDir, 100)[index], index };
  const { draft } = build(session, cards.get(rome), startingFields(session, cards.get(rome)), toPolygons(session.original!.geometry));
  for (const waiting of [words, ruler, border, renamed, years]) assert.ok(!shown(draft, waiting));
});

test('only suggestions still waiting or turned down are listed', () => {
  const second = edit(rome, { summary: 'Second words.' });
  const as = (number: number, status: Listed['status'], extra: Partial<Listed> = {}): Listed => ({ number, body: '', status, change: words, ...extra });
  const others = [as(1, 'open'), as(2, 'approved'), as(3, 'closed', { rejected: true }), as(4, 'closed', { rejected: false }), as(5, 'closed')];
  const listed = (live: boolean) => likelyRepeats(second, others, () => live).map(({ number }) => number);
  assert.deepEqual(listed(false), [1, 2, 3]);
  // an approved one that has reached the map is old news
  assert.deepEqual(listed(true), [1, 3]);
});

test('what people are told', () => {
  const second = edit(rome, { summary: 'Second.' });
  assert.equal(explain(match(second, words)!), 'also changes the description. Only one of the two can be approved.');
  assert.equal(explain(match({ ...words }, words)!), 'makes the same change.');
  assert.equal(explain(match(add('Testtown'), add('Test Town'))!), 'looks like the same realm.');
  assert.equal(explain(match(second, words)!, 'approved'), 'also changes the description and is approved. Send yours after Sunday, when it is on the map.');
  assert.equal(explain(match(second, words)!, 'closed'), 'also changes the description and was turned down. Yours may not be accepted.');
  assert.equal(explain(match({ ...words }, words)!, 'closed'), 'makes the same change and was turned down. Yours may not be accepted.');
  assert.match(explain(match(words, renamed)!), /^renames the realm\./);
});

/** Publishes one then the other, as approving both would. */
function approveBoth(first: Change, second: Change) {
  const data = copyOfData();
  applySuggestion(data, first);
  const before = copyOfData();
  cpSync(data, before, { recursive: true });
  try {
    applySuggestion(data, second);
  } catch (error) {
    assert.equal((error as Error).message, STALE);
    // a refusal leaves nothing half written
    assert.deepEqual(readMap(data, 100), readMap(before, 100));
    return undefined;
  }
  const realm = readMap(data, 100)[first.target!.index];
  const card = readdirSync(join(data, 'empires')).map((file) => JSON.parse(readFileSync(join(data, 'empires', file), 'utf8')) as Empire);
  return { realm, card: card.find((each) => each.name === realm.properties.name)! };
}

for (const [label, waiting, mine, expected] of cases.filter(([, a, b]) => a.target && b.target)) {
  if (expected === 'silent') continue;
  test(`${label}: approving the second is ${expected === 'apart' ? 'safe' : 'refused'}`, () => {
    assert.equal(!!approveBoth(waiting, mine), expected === 'apart');
  });
}

test('approving one never undoes the other', () => {
  for (const [first, second] of [[ruler, words], [words, ruler]]) {
    const result = approveBoth(first, second)!;
    assert.equal(result.realm.properties.partOf, 'Persia');
    assert.equal(result.card.summary, 'First words.');
  }
  const redrawnThenWorded = approveBoth(border, words)!;
  assert.notDeepEqual(redrawnThenWorded.realm.geometry, readMap(dataDir, 100)[indexOfRealm(rome)].geometry);
  assert.equal(redrawnThenWorded.card.summary, 'First words.');
});

const described = (summary: string) => edit(rome, { summary });
const listed = (...changes: Change[]) => changes.map((change, i) => ({ number: i + 1, change }));

test('the most alike come first, and only three are shown', () => {
  const mine = described('An empire around the Mediterranean sea.');
  const others = listed(
    border,
    described('Something else entirely.'),
    described('An empire around the Mediterranean.'),
    { ...mine, source: 'Another book' },
    edit('Han', { summary: 'Han.' }),
  );
  const order = rank(mine, others).map(({ number }) => number);
  // the same change, then the closest wording, then the other wording; the border is no repeat
  assert.deepEqual(order, [4, 3, 2]);
  const alike = listed(...Array.from({ length: 5 }, () => mine)).map((each) => ({ ...each, body: '', status: 'open' as const }));
  assert.equal(likelyRepeats(mine, alike, () => false).length, MOST_SHOWN);
});

test('new realms are ranked by how much ground and name they share', () => {
  const mine = add('Test Town');
  const order = rank(mine, listed(add('Elsewhere', 20.8, 20), add('Test Town', 60, 20), add('Test Town', 20.2, 20), add('Testville', 20, 20))).map(({ number }) => number);
  assert.deepEqual(order, [3, 4, 2, 1]);
});

test('likeness runs from nothing to everything', () => {
  assert.equal(similarity(words, words), 1);
  assert.equal(similarity(words, border), 0);
  assert.equal(similarity(border, border), 1);
  const close = similarity(described('one two three four'), described('one two three five'));
  assert.ok(close > 0.5 && close < 1);
});

// outlines that cut across themselves, on which the clipping library gives up
const knot: Polygons[] = [
  [[[[0.06, 0.08], [0.03, 0.05], [0.05, 0.06], [0.01, 0.03], [0.09, 0.09], [0.08, 0.01], [0.06, 0.08]]]],
  [[[[0.04, 0.02], [0, 0.08], [0.09, 0.03], [0.07, 0.09], [0.02, 0.06], [0.03, 0.04], [0.04, 0.02]]]],
];

test('an outline the clipping library cannot handle does not break anything', () => {
  const [mine, theirs] = knot.map((polygons, i) => add(`Knot ${i}`, 0, 0, { shape: { polygons } }));
  assert.doesNotThrow(() => rank(mine, [{ number: 1, change: theirs }]));
  assert.doesNotThrow(() => rank(theirs, [{ number: 1, change: mine }]));
  assert.doesNotThrow(() => sideBySide([], theirs, knot[0]));
  assert.doesNotThrow(() => sideBySide([], mine, knot[1]));
});
