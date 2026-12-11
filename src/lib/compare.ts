// What a change does, realm by realm: the fields on its card and the land it gains
// and loses. Used to review both suggestions and pull requests.
import { z } from 'zod';
import { applyToCard, applyToMap, formatYear, toPolygons, type Change, type Empire, type Polygons, type Realm } from './change.ts';
import { changedAreas } from './geometry.ts';

export interface Row {
  label: 'Name' | 'Ruled by' | 'Existed' | 'Description' | 'Sources';
  before: string;
  after: string;
}

/** One realm as it was, or as it would be. */
interface Side {
  name: string;
  partOf?: string;
  card?: Empire;
}

const years = (valid?: [number, number][]) => (valid ?? []).map(([from, to]) => `${formatYear(from)} to ${formatYear(to)}`).join(', ');

/** The fields filled in on either side. */
function rowsFor(before: Side | undefined, after: Side | undefined, sources: boolean): Row[] {
  const values = (side?: Side) => [side?.name, side?.partOf, years(side?.card?.valid), side?.card?.summary, sources ? side?.card?.sources.join('\n') : ''];
  const [old, next] = [values(before), values(after)];
  return (['Name', 'Ruled by', 'Existed', 'Description', 'Sources'] as const)
    .map((label, i) => ({ label, before: old[i] ?? '', after: next[i] ?? '' }))
    .filter(({ before, after }) => before || after);
}

/** For a suggestion. `original` is the shape being edited, absent for a new realm. */
export function cardRows(change: Change, original: Realm | undefined, cards: Map<string, Empire>): Row[] {
  const before = change.target && { name: change.target.name, partOf: original?.properties.partOf, card: cards.get(change.target.name) };
  // a suggestion that left "ruled by" alone keeps whatever the map has now
  const partOf = change.was && change.was.partOf === undefined ? original?.properties.partOf : change.partOf;
  // a renamed realm takes its old card with it
  const card = cards.get(change.name) ?? cards.get(change.target?.name ?? '');
  const after = { name: change.name, partOf, card: applyToCard(card, change) };
  // the source a suggestion adds is shown on its own, with who gave it
  return rowsFor(before, after, false);
}

/** A data file a pull request touches. A side is absent where the file does not exist. */
export interface DataFile {
  path: string;
  before?: string;
  after?: string;
}

export interface Entry {
  name: string;
  /** The map it is on, absent when only its card changed */
  year?: number;
  rows: Row[];
  shape: 'same' | 'new' | 'removed' | 'changed';
  changed?: ReturnType<typeof changedAreas>;
  /** The shapes this is about */
  before: Realm[];
  after: Realm[];
}

const BORDERS = /^data\/borders\/(-?\d+)\.geojson$/;
const CARDS = /^data\/empires\/[^/]+\.json$/;

// a pull request is written by a stranger, so check its shape before drawing it
const ring = z.array(z.tuple([z.number(), z.number()])).min(4);
const mapSchema = z.object({
  features: z.array(
    z.looseObject({
      type: z.literal('Feature'),
      properties: z.looseObject({ name: z.string(), partOf: z.string().optional() }),
      geometry: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1) }),
        z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring).min(1)).min(1) }),
      ]),
    }),
  ),
});
const cardSchema = z.looseObject({
  name: z.string(),
  summary: z.string().optional(),
  valid: z.array(z.tuple([z.number(), z.number()])).optional(),
  sources: z.array(z.string()),
});

export const readFeatures = (text?: string) => (text ? (mapSchema.parse(JSON.parse(text)).features as unknown as Realm[]) : []);
const readCard = (text?: string): Empire | undefined => (text ? cardSchema.parse(JSON.parse(text)) : undefined);

const polygons = (features: Realm[]) => features.flatMap((f) => toPolygons(f.geometry));
const geometry = (features: Realm[]) => features.map((f) => JSON.stringify(f.geometry)).sort().join();

/** The realms that differ between two versions of one map, paired old with new. */
function pairs(old: Realm[], next: Realm[]) {
  const same = new Map<string, number>();
  for (const feature of old) same.set(JSON.stringify(feature), (same.get(JSON.stringify(feature)) ?? 0) + 1);
  const came = next.filter((feature) => {
    const left = same.get(JSON.stringify(feature));
    if (left) same.set(JSON.stringify(feature), left - 1);
    return !left;
  });
  const gone = old.filter((feature) => {
    const left = same.get(JSON.stringify(feature));
    if (left) same.set(JSON.stringify(feature), left - 1);
    return !!left;
  });

  const groups = new Map<string, { before: Realm[]; after: Realm[] }>();
  const group = (key: string) => groups.get(key) ?? groups.set(key, { before: [], after: [] }).get(key)!;
  const unpaired = new Set(gone);
  for (const feature of came) {
    // the same outline under another name is a rename, not one realm lost and another found
    const outline = JSON.stringify(feature.geometry);
    const was = [...unpaired].find((f) => JSON.stringify(f.geometry) === outline && f.properties.name !== feature.properties.name);
    if (was) {
      unpaired.delete(was);
      const renamed = group(`${was.properties.name}\0${feature.properties.name}`);
      renamed.before.push(was);
      renamed.after.push(feature);
    } else group(feature.properties.name).after.push(feature);
  }
  for (const feature of unpaired) group(feature.properties.name).before.push(feature);
  return [...groups.values()];
}

/** Everything the changed data files do. `cards` are the ones the site already has. */
export function compareData(files: DataFile[], cards: Map<string, Empire>): { entries: Entry[]; skipped: string[] } {
  const oldCards = new Map(cards);
  const newCards = new Map(cards);
  const touched = new Set<string>();
  const skipped: string[] = [];
  const entries: Entry[] = [];

  for (const file of files.filter((f) => CARDS.test(f.path))) {
    const [before, after] = [readCard(file.before), readCard(file.after)];
    if (before) oldCards.set(before.name, before);
    if (after) newCards.set(after.name, after);
    if (before && !after) newCards.delete(before.name);
    if (after && !before) oldCards.delete(after.name);
    touched.add((after ?? before)!.name);
  }

  const mapped = new Set<string>();
  for (const file of files) {
    const year = BORDERS.exec(file.path)?.[1];
    if (!year) {
      if (!CARDS.test(file.path)) skipped.push(file.path);
      continue;
    }
    const [old, next] = [readFeatures(file.before), readFeatures(file.after)];
    for (const { before, after } of pairs(old, next)) {
      const [was, is] = [before[0]?.properties.name, after[0]?.properties.name];
      const name = is ?? was;
      const had = was !== undefined || old.some((f) => f.properties.name === name);
      const has = is !== undefined || next.some((f) => f.properties.name === name);
      const sameShape = geometry(before) === geometry(after);
      const side = (realm: string, features: Realm[], all: Realm[], known: Map<string, Empire>): Side => ({
        name: realm,
        partOf: (features[0] ?? all.find((f) => f.properties.name === realm))?.properties.partOf,
        card: known.get(realm),
      });
      mapped.add(name);
      entries.push({
        name,
        year: Number(year),
        rows: rowsFor(had ? side(was ?? name, before, old, oldCards) : undefined, has ? side(name, after, next, newCards) : undefined, true),
        shape: !had ? 'new' : !has ? 'removed' : sameShape ? 'same' : 'changed',
        changed: sameShape ? undefined : changedAreas(had ? polygons(before) : undefined, polygons(after)),
        before,
        after,
      });
    }
  }

  for (const name of touched) {
    if (mapped.has(name)) continue;
    const [before, after] = [oldCards.get(name), newCards.get(name)];
    const rows = rowsFor(before && { name, card: before }, after && { name, card: after }, true);
    if (rows.some((row) => row.before !== row.after)) entries.push({ name, rows, shape: 'same', before: [], after: [] });
  }

  entries.sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.name.localeCompare(b.name));
  return { entries, skipped };
}

/** What to draw to set another suggestion's border beside one's own. */
export interface SideBySide {
  /** The border as the map has it, absent for a new realm */
  now?: Polygons;
  theirs: Polygons;
  /** The land only one of the two borders takes in */
  onlyTheirs: Polygons;
  onlyMine: Polygons;
}

/**
 * Nothing if the other leaves the border alone, or was drawn on a border that has
 * since changed. `mine` is absent until a new realm has been drawn.
 */
export function sideBySide(features: Realm[], theirs: Change, mine?: Polygons, now?: Polygons): SideBySide | undefined {
  if (!theirs.shape) return undefined;
  try {
    const shape = toPolygons(applyToMap(features, theirs).feature.geometry);
    const differ = mine && changedAreas(mine, shape);
    return { now, theirs: shape, onlyTheirs: differ ? differ.added : shape, onlyMine: differ ? differ.removed : [] };
  } catch {
    // out of date, or an outline the clipping library gives up on
    return undefined;
  }
}
