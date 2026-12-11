// One suggested edit to one realm: what it looks like, how it is packed into a
// GitHub issue, and how it is applied. The app and the GitHub job both use this
// file, so the preview a reviewer sees is what gets published. Keep it free of
// anything that only exists in the browser build.
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { z } from 'zod';
import { openWater, prepareLand } from './geometry.ts';

export const REPO = 'iamemilio/histomaps';
/** The label the bot puts on a suggestion it has saved for the next release. */
export const APPROVED = 'approved';

/** Longest link GitHub accepts, with room to spare. */
const LINK_LIMIT = 7500;
/** Largest unpacked change that is read, so a packed one cannot be a bomb. */
const SIZE_LIMIT = 500_000;

export type Point = [number, number];
/** Pieces, each an outline ring followed by any holes. Rings repeat their first point at the end. */
export type Polygons = Point[][][];

export interface RealmProperties {
  name: string;
  label?: Point;
  area?: number;
  partOf?: string;
  color?: string;
}

export type Realm = Feature<Polygon | MultiPolygon, RealmProperties>;

export interface Empire {
  name: string;
  valid?: [number, number][];
  summary?: string;
  sources: string[];
}

export const formatYear = (year: number) => (year < 0 ? `${-year} BCE` : `${year || 1} CE`);

const line = (max: number) => z.string().trim().max(max).regex(/^[^\p{Cc}]*$/u, 'no line breaks or control characters');
const prose = (max: number) => z.string().trim().max(max).regex(/^(?:[^\p{Cc}]|\n)*$/u, 'no control characters');
const year = z.number().int().min(-10000).max(2100);
const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(point).min(4).max(20000);
const polygons = z.array(z.array(ring).min(1).max(200)).min(1).max(500);
/** Replace `remove` points from `at` with `add`, in one ring. */
const splice = z.tuple([
  z.number().int().min(0),
  z.number().int().min(0),
  z.number().int().min(0),
  z.number().int().min(0),
  z.array(point).max(20000),
]);

export const changeSchema = z.strictObject({
  v: z.literal(1),
  year,
  /** The shape being edited. Absent when adding a realm that is missing. */
  target: z.strictObject({ index: z.number().int().min(0), name: line(120), hash: z.string().max(16) }).optional(),
  name: line(120).min(1),
  partOf: line(120),
  /**
   * For an edit, what the text it changes said before, so approving it cannot undo
   * a change it never saw. Absent on suggestions sent before this was recorded.
   */
  was: z
    .strictObject({ partOf: z.string().max(500).optional(), summary: z.string().max(2000).optional(), valid: z.array(z.tuple([year, year])).max(50).optional() })
    .optional(),
  /** Only present if the border changed */
  shape: z.union([z.strictObject({ splices: z.array(splice).max(2000), add: polygons.optional() }), z.strictObject({ polygons })]).optional(),
  summary: prose(600).optional(),
  valid: z.array(z.tuple([year, year]).refine(([from, to]) => from <= to, 'start year is after end year')).max(8).optional(),
  source: line(300).min(5),
  credit: line(80),
});

export type Change = z.infer<typeof changeSchema>;

export function toPolygons({ type, coordinates }: Polygon | MultiPolygon): Polygons {
  return (type === 'Polygon' ? [coordinates] : coordinates) as Polygons;
}

export function toGeometry(shape: Polygons): Polygon | MultiPolygon {
  return shape.length === 1 ? { type: 'Polygon', coordinates: shape[0] } : { type: 'MultiPolygon', coordinates: shape };
}

/** Tells whether a shape is still the one an edit was made against. */
export function fingerprint(shape: Polygons) {
  let hash = 2166136261;
  for (const char of JSON.stringify(shape)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash.toString(16);
}

/** The runs of points that differ between two rings, as [at, remove, add]. */
function diffRing(before: Point[], after: Point[]): [number, number, Point[]][] {
  const a = before.map(String);
  const b = after.map(String);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const rows = endA - start;
  const columns = endB - start;
  if (!rows && !columns) return [];
  if (!rows || !columns || rows * columns > 4_000_000) return [[start, rows, after.slice(start, endB)]];

  // longest common subsequence, so two separate tweaks do not drag along everything between them
  const common = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      common[i][j] = a[start + i] === b[start + j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const runs: [number, number, Point[]][] = [];
  let i = 0;
  let j = 0;
  let open: [number, number, Point[]] | undefined;
  while (i < rows || j < columns) {
    if (i < rows && j < columns && a[start + i] === b[start + j]) {
      open = undefined;
      i++;
      j++;
      continue;
    }
    if (!open) runs.push((open = [start + i, 0, []]));
    if (j >= columns || (i < rows && common[i + 1][j] >= common[i][j + 1])) {
      open[1]++;
      i++;
    } else {
      open[2].push(after[start + j]);
      j++;
    }
  }
  return runs;
}

/**
 * What to send for a changed border, or nothing if it did not change. Pieces
 * beyond the original ones are new, and are sent whole.
 */
export function diffShape(before: Polygons, after: Polygons): Change['shape'] {
  const sameLayout = after.length >= before.length && before.every((piece, p) => piece.length === after[p].length);
  if (!sameLayout) return { polygons: after };
  const add = after.slice(before.length);
  const splices = before.flatMap((piece, p) =>
    piece.flatMap((points, r) => diffRing(points, after[p][r]).map(([at, remove, add]) => [p, r, at, remove, add] as [number, number, number, number, Point[]])),
  );
  return splices.length || add.length ? { splices, ...(add.length && { add }) } : undefined;
}

function patchShape(before: Polygons, shape: Change['shape']): Polygons {
  if (!shape) return before;
  if ('polygons' in shape) return shape.polygons;
  const after = before.map((piece) => piece.map((points) => [...points]));
  // from the end of each ring backwards, so earlier positions stay valid
  for (const [p, r, at, remove, add] of [...shape.splices].sort((x, y) => y[2] - x[2])) {
    const points = after[p]?.[r];
    if (!points || at + remove > points.length) throw new Error('The border edit does not fit this shape.');
    points.splice(at, remove, ...add);
  }
  return polygons.parse([...after, ...(shape.add ?? [])]);
}

function areaOf(shape: Polygons) {
  const total = shape.reduce((sum, [outline]) => {
    const twice = outline.reduce((s, [x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length];
      return s + x * ny - nx * y;
    }, 0);
    return sum + Math.abs(twice) / 2;
  }, 0);
  return Math.round(total);
}

export const STALE = 'This realm has changed since the suggestion was made, so it needs to be made again.';

/** Land is anywhere some shape on the map already covers. */
function checkLand(features: Realm[], shape: Polygons) {
  const land = prepareLand(features.map((f) => toPolygons(f.geometry)));
  if (openWater(shape, land).length) throw new Error(WATER);
}

export const WATER = 'This shape takes in open water, which a realm cannot own.';

/** The edited feature, and where it goes. `index` is undefined for a new realm. */
export function applyToMap(features: Realm[], change: Change): { feature: Realm; index?: number } {
  const { target, name, partOf, was } = change;
  if (!target) {
    if (!change.shape || !('polygons' in change.shape)) throw new Error('A new realm needs a drawn border.');
    checkLand(features, change.shape.polygons);
    const properties: RealmProperties = { name, area: areaOf(change.shape.polygons), ...(partOf && { partOf }) };
    return { feature: { type: 'Feature', properties, geometry: toGeometry(change.shape.polygons) } };
  }

  const old = features[target.index];
  if (!old || old.properties.name !== target.name) throw new Error(STALE);
  // a redrawn border only fits the outline it was drawn from; an edit to the text does not care
  if ((change.shape || !was) && fingerprint(toPolygons(old.geometry)) !== target.hash) throw new Error(STALE);
  if (was?.partOf !== undefined && (old.properties.partOf ?? '') !== was.partOf) throw new Error(STALE);
  // only what was changed is written, so it cannot undo a change approved before it
  const holder = was && was.partOf === undefined ? old.properties.partOf : partOf;
  const properties: RealmProperties = { ...old.properties, name, partOf: holder };
  if (!holder) delete properties.partOf;
  // the old label position may no longer be on the shape
  if (change.shape) delete properties.label;
  let geometry = old.geometry;
  if (change.shape) {
    const shape = patchShape(toPolygons(old.geometry), change.shape);
    checkLand(features, shape);
    geometry = toGeometry(shape);
  }
  return { feature: { type: 'Feature', properties, geometry }, index: target.index };
}

/** The realm's card after the edit. */
/** Refuses a card edit whose starting text has since been changed by someone else. */
export function checkCard(old: Empire | undefined, { was }: Change) {
  if (was?.summary !== undefined && (old?.summary ?? '') !== was.summary) throw new Error(STALE);
  if (was?.valid && JSON.stringify(old?.valid ?? []) !== JSON.stringify(was.valid)) throw new Error(STALE);
}

export function applyToCard(old: Empire | undefined, { year, name, summary, valid, source, credit }: Change): Empire {
  const cited = `${source} (${formatYear(year)} map${credit ? `, added by ${credit}` : ''})`;
  const next: Empire = { ...old, name, sources: [...new Set([...(old?.sources ?? []), cited])] };
  if (summary !== undefined) next.summary = summary || undefined;
  if (valid !== undefined) next.valid = valid.length ? valid : undefined;
  return next;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > SIZE_LIMIT) throw new Error('The change is too large.');
    chunks.push(next.value);
  }
  return new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

/** Plain JSON when it is short, compressed when it is not. */
export async function encode(change: Change) {
  const json = JSON.stringify(change);
  if (json.length < 1500) return json;
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return `z:${btoa(Array.from(packed, (byte) => String.fromCharCode(byte)).join(''))}`;
}

export async function decode(text: string): Promise<Change> {
  let json = text.trim();
  if (json.length > SIZE_LIMIT) throw new Error('The change is too large.');
  if (json.startsWith('z:')) {
    const packed = Uint8Array.from(atob(json.slice(2)), (char) => char.charCodeAt(0));
    json = new TextDecoder().decode(await pipe(packed, new DecompressionStream('deflate-raw')));
  }
  return changeSchema.parse(JSON.parse(json));
}

/** The packed change inside an issue made from the suggestion form. */
export function changeInIssue(body: string) {
  const found = /### Change data\s+```[a-z]*\r?\n([\s\S]*?)\r?\n```/.exec(body);
  if (!found) throw new Error('This issue has no change data.');
  return found[1];
}

export const headline = ({ target, name, year }: Change) =>
  target ? `Edit ${target.name || 'an unnamed area'} on the ${formatYear(year)} map` : `Add ${name} to the ${formatYear(year)} map`;

/** The change as "key: value" lines of Markdown, for its issue and the comment on it. */
export function describe(change: Change, clean: (value: string) => string = (value) => value) {
  const { target, was, name, year, shape, partOf, valid, summary, source, credit } = change;
  const holderChanged = !!target && was?.partOf !== undefined;
  const lines: [string, string | false | undefined][] = [
    [target ? 'Edit' : 'New realm', target ? target.name || 'an unnamed area' : name],
    ['Map', formatYear(year)],
    ['New name', !!target && name !== target.name && name],
    ['Border', shape && (target ? 'changed' : 'drawn')],
    ['Ruled by', holderChanged ? partOf || 'removed' : !(target && was) && partOf],
    ['Existed', valid && (valid.map(([from, to]) => `${formatYear(from)} to ${formatYear(to)}`).join(', ') || 'removed')],
    ['Description', summary !== undefined && (summary || 'removed')],
    ['Source', source],
    ['From', credit],
  ];
  return lines
    .flatMap(([key, value]) => (value ? [`**${key}:** ${clean(value.replace(/\s+/g, ' '))}`] : []))
    .join('\n');
}

/** The part of the app an issue was opened from, written on it. */
export type Origin = 'Realm card' | 'Map menu' | 'Side menu';

/**
 * The GitHub page that opens with the suggestion filled in. If it is too long
 * for a link, `paste` holds what the contributor has to paste instead. `data` is
 * the packed change, which the issue can be recognised by.
 */
export async function issueLink(change: Change, from: Origin): Promise<{ url: string; data: string; paste?: string }> {
  const data = await encode(change);
  const fields = {
    template: 'suggestion.yml',
    title: `Suggestion: ${change.name}`,
    what: `${describe(change)}\n**Sent from:** ${from}`,
  };
  const link = (extra: Record<string, string>) => `https://github.com/${REPO}/issues/new?${new URLSearchParams({ ...fields, ...extra })}`;
  const url = link({ data });
  return url.length <= LINK_LIMIT ? { url, data } : { url: link({}), data, paste: data };
}
