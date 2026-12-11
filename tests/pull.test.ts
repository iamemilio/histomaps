import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Empire } from '../src/lib/change.ts';
import { compareData, type DataFile } from '../src/lib/compare.ts';
import { readPull } from '../src/lib/github.ts';

const realm = (name: string, left: number, right: number, extra: object = {}) => ({
  type: 'Feature',
  properties: { name, ...extra },
  geometry: { type: 'Polygon', coordinates: [[[left, 0], [right, 0], [right, 10], [left, 10], [left, 0]]] },
});
const map = (...features: object[]) => JSON.stringify({ type: 'FeatureCollection', features });
const mapFile = (before: string, after: string): DataFile => ({ path: 'data/borders/100.geojson', before, after });
const card = (summary: string) => JSON.stringify({ name: 'Rome', summary, sources: [] });
const rome: Empire = { name: 'Rome', summary: 'Old.', sources: [] };
const cards = new Map([['Rome', rome]]);
const brief = (files: DataFile[]) => compareData(files, cards).entries.map(({ name, shape }) => `${name}: ${shape}`);

test('only the realms that changed are listed', () => {
  const same = realm('Han', 40, 50);
  const files = [mapFile(map(same, realm('Rome', 0, 10), realm('Dacia', 20, 22)), map(same, realm('Rome', 0, 12), realm('Axum', 30, 32)))];
  assert.deepEqual(brief(files), ['Axum: new', 'Dacia: removed', 'Rome: changed']);
  const gained = compareData(files, cards).entries.find((entry) => entry.name === 'Rome')!.changed!;
  assert.equal(gained.added.length, 1);
  assert.equal(gained.removed.length, 0);
});

test('a rename is one change, not a realm lost and another found', () => {
  const [entry, ...rest] = compareData([mapFile(map(realm('Dacia', 0, 10)), map(realm('Dacians', 0, 10, { partOf: 'Rome' })))], cards).entries;
  assert.equal(rest.length, 0);
  assert.equal(entry.shape, 'same');
  assert.equal(entry.changed, undefined);
  assert.deepEqual(entry.rows.map((row) => [row.label, row.before, row.after]), [['Name', 'Dacia', 'Dacians'], ['Ruled by', '', 'Rome']]);
});

test('a change to a card alone is listed too, with other files left to GitHub', () => {
  const { entries, skipped } = compareData([{ path: 'data/empires/rome.json', before: card('Old.'), after: card('New.') }, { path: 'data/overlays/962.geojson' }], cards);
  assert.deepEqual(skipped, ['data/overlays/962.geojson']);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].rows.filter((row) => row.before !== row.after), [{ label: 'Description', before: 'Old.', after: 'New.' }]);
});

test('data that is not a map is refused rather than drawn', () => {
  assert.throws(() => compareData([mapFile(map(), '{"features":[{"type":"Feature"}]}')], cards));
});

test('a pull request is compared from where its branch started, reading its files from its own repository', async () => {
  const asked: string[] = [];
  const answers: Record<string, unknown> = {
    '/pulls/5': { base: { sha: 'main-now' }, head: { sha: 'tip', repo: { full_name: 'friend/histomaps' } } },
    '/compare/main-now...tip': {
      merge_base_commit: { sha: 'start' },
      files: [{ filename: 'data/borders/100.geojson', status: 'modified' }, { filename: 'data/empires/new.json', status: 'added' }, { filename: 'README.md', status: 'modified' }],
    },
  };
  const real = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const answer = Object.entries(answers).find(([end]) => url.endsWith(end))?.[1];
    return new Response(answer ? JSON.stringify(answer) : 'file');
  };
  try {
    const { files, others } = await readPull(5);
    assert.deepEqual(others, ['README.md']);
    assert.equal(files[1].before, undefined);
    assert.ok(asked.some((url) => url.endsWith('/iamemilio/histomaps/start/data/borders/100.geojson')));
    assert.ok(asked.some((url) => url.endsWith('/friend/histomaps/tip/data/borders/100.geojson')));
  } finally {
    globalThis.fetch = real;
  }
});
