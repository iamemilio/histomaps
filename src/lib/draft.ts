// What the contributor has typed and drawn, and the change that comes out of it.
import { diffShape, fingerprint, toPolygons, type Change, type Empire, type Origin, type Polygons, type Realm } from './change.ts';
import { sameOutline } from './geometry.ts';

/** One suggestion in progress: a single realm on a single map. */
export interface Session {
  year: number;
  /** Where the editor was opened from */
  from: Origin;
  /** The shape being edited and its place in the map file; absent for a new realm */
  original?: Realm;
  index?: number;
  draft?: Draft;
}

export interface Years {
  from: string;
  fromBce: boolean;
  to: string;
  toBce: boolean;
}

export interface Fields {
  name: string;
  partOf: string;
  summary: string;
  years: Years[];
  source: string;
  credit: string;
}

export interface Draft {
  fields: Fields;
  shape?: Polygons;
}

const toRow = ([from, to]: [number, number]): Years => ({
  from: String(Math.abs(from)),
  fromBce: from < 0,
  to: String(Math.abs(to)),
  toBce: to < 0,
});

const toRange = ({ from, fromBce, to, toBce }: Years): [number, number] => [
  (fromBce ? -1 : 1) * Number(from),
  (toBce ? -1 : 1) * Number(to),
];

export function startingFields({ original }: Session, card?: Empire): Fields {
  return {
    name: original?.properties.name ?? '',
    partOf: original?.properties.partOf ?? '',
    summary: card?.summary ?? '',
    years: (card?.valid ?? []).map(toRow),
    source: '',
    credit: '',
  };
}

/** As a reader sees it: the map runs spaces and line breaks together. */
const reads = (text: string) => text.trim().replace(/\s+/g, ' ');
/** What was typed, or what was already there if only the spacing differs. */
const typed = (now: string, was: string) => (reads(now) === reads(was) ? was : now.trim());

/** What the drawn border changes, or nothing if it looks as it did. */
export function borderChange({ original }: Session, shape?: Polygons): Change['shape'] {
  if (!original) return shape && { polygons: shape };
  if (!shape) return undefined;
  const before = toPolygons(original.geometry);
  const diff = diffShape(before, shape);
  return diff && !sameOutline(before, shape) ? diff : undefined;
}

/**
 * Why the suggestion cannot be sent yet, or the change to send. `draft` is what
 * has been done so far, finished or not, to compare with what others have sent.
 */
export function build(
  session: Session,
  card: Empire | undefined,
  fields: Fields,
  shape?: Polygons,
  border = borderChange(session, shape),
): { draft: Change; change?: Change; missing?: string } {
  const { original, index, year } = session;
  const before = startingFields(session, card);
  const name = typed(fields.name, before.name);
  const partOf = typed(fields.partOf, before.partOf);
  const summary = typed(fields.summary, before.summary);
  const ranges = fields.years.map(toRange);
  const filled = fields.years.every(({ from, to }) => /^\d{1,5}$/.test(from) && /^\d{1,4}$/.test(to));
  // compared as numbers, so retyping a year is not a change
  const yearsChanged = filled && JSON.stringify(ranges) !== JSON.stringify(card?.valid ?? []);

  const draft: Change = {
    v: 1,
    year,
    ...(original && {
      target: { index: index!, name: original.properties.name, hash: fingerprint(toPolygons(original.geometry)) },
      was: {
        ...(partOf !== before.partOf && { partOf: before.partOf }),
        ...(summary !== before.summary && { summary: before.summary }),
        ...(yearsChanged && { valid: card?.valid ?? [] }),
      },
    }),
    name,
    partOf,
    ...(border && { shape: border }),
    ...(summary !== before.summary && { summary }),
    ...(yearsChanged && { valid: ranges }),
    source: fields.source.trim(),
    credit: fields.credit.trim(),
  };

  if (!original && !shape) return { draft, missing: 'Draw the border on the map: click to add points, then click the first one to finish.' };
  if (original && !shape) return { draft, missing: 'The border was removed. Press Cancel to start again.' };
  if (!fields.name.trim()) return { draft, missing: 'Give it a name.' };
  if (!filled) return { draft, missing: 'Fill in both years, or remove the row.' };
  if (ranges.some(([from, to]) => from > to)) return { draft, missing: 'A start year is after its end year.' };
  // the limits the bot holds a suggestion to
  if (ranges.length > 8) return { draft, missing: 'Use at most 8 rows of years.' };
  if (ranges.some(([from, to]) => from < -10000 || to > 2100)) return { draft, missing: 'Years run from 10000 BCE to 2100 CE.' };

  const changed = border || name !== before.name || partOf !== before.partOf || summary !== before.summary || yearsChanged;
  if (!changed) return { draft, missing: 'Change something first: drag the border on the map, or edit a field.' };
  if (fields.source.trim().length < 5) return { draft, missing: 'Say where this comes from.' };

  return { draft, change: draft };
}
