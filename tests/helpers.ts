import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffShape, fingerprint, toPolygons, type Change, type Polygons, type Realm } from '../src/lib/change.ts';

/** A frozen copy, so publishing a change to data/ cannot break the tests. */
export const dataDir = fileURLToPath(new URL('./fixtures/data/', import.meta.url));

export const readMap = (folder: string, year: number): Realm[] =>
  JSON.parse(readFileSync(join(folder, 'borders', `${year}.geojson`), 'utf8')).features;

const made: string[] = [];
process.on('exit', () => made.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** An empty folder that is removed when the tests finish. */
export function tempFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'histomaps-test-'));
  made.push(folder);
  return folder;
}

/** A throwaway copy of data/, so tests can write to it. */
export function copyOfData() {
  const folder = tempFolder();
  cpSync(dataDir, folder, { recursive: true });
  // git does not keep empty folders, and the validator expects this one
  mkdirSync(join(folder, 'overlays'), { recursive: true });
  return folder;
}

export const square = (x = 0, y = 0, size = 2): Polygons => [
  [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]],
];

/** An edit of one realm on the 100 CE map. */
export function editOf(index: number, extra: Partial<Change> = {}, after?: Polygons): Change {
  const old = readMap(dataDir, 100)[index];
  const before = toPolygons(old.geometry);
  return {
    v: 1,
    year: 100,
    target: { index, name: old.properties.name, hash: fingerprint(before) },
    name: old.properties.name,
    partOf: old.properties.partOf ?? '',
    ...(after && { shape: diffShape(before, after) }),
    source: 'A book, page 1',
    credit: '',
    ...extra,
  };
}

export const indexOfRealm = (name: string) => readMap(dataDir, 100).findIndex((f) => f.properties.name === name);
