// What the contributor has typed and drawn, and the change that comes out of it.
import { diffShape, fingerprint, toPolygons, type Change, type Empire, type Polygons, type Realm } from './change.ts';

/** One suggestion in progress: a single realm on a single map. */
export interface Session {
  year: number;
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

/**
 * Why the suggestion cannot be sent yet, or the change to send. `draft` is what
 * has been done so far, finished or not, to compare with what others have sent.
 */
export function build(session: Session, card: Empire | undefined, fields: Fields, shape?: Polygons): { draft: Change; change?: Change; missing?: string } {
  const { original, index, year } = session;
  const before = startingFields(session, card);
  const border = original ? shape && diffShape(toPolygons(original.geometry), shape) : shape && { polygons: shape };
  const ranges = fields.years.map(toRange);
  const filled = fields.years.every(({ from, to }) => /^\d{1,5}$/.test(from) && /^\d{1,4}$/.test(to));
  const yearsChanged = JSON.stringify(fields.years) !== JSON.stringify(before.years);

  const draft: Change = {
    v: 1,
    year,
    ...(original && {
      target: { index: index!, name: original.properties.name, hash: fingerprint(toPolygons(original.geometry)) },
      was: {
        ...(fields.partOf !== before.partOf && { partOf: before.partOf }),
        ...(fields.summary !== before.summary && { summary: before.summary }),
        ...(yearsChanged && { valid: card?.valid ?? [] }),
      },
    }),
    name: fields.name.trim(),
    partOf: fields.partOf.trim(),
    ...(border && { shape: border }),
    ...(fields.summary !== before.summary && { summary: fields.summary.trim() }),
    ...(yearsChanged && filled && { valid: ranges }),
    source: fields.source.trim(),
    credit: fields.credit.trim(),
  };

  if (!original && !shape) return { draft, missing: 'Draw the border on the map: click to add points, then click the first one to finish.' };
  if (original && !shape) return { draft, missing: 'The border was removed. Press Cancel to start again.' };
  if (!fields.name.trim()) return { draft, missing: 'Give it a name.' };
  if (!filled) return { draft, missing: 'Fill in both years, or remove the row.' };
  if (ranges.some(([from, to]) => from > to)) return { draft, missing: 'A start year is after its end year.' };

  const changed = border || fields.name !== before.name || fields.partOf !== before.partOf || fields.summary !== before.summary || yearsChanged;
  if (!changed) return { draft, missing: 'Change something first: drag the border on the map, or edit a field.' };
  if (fields.source.trim().length < 5) return { draft, missing: 'Say where this comes from.' };

  return { draft, change: draft };
}
