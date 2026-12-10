import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { useEffect, useState } from 'react';
import realmIndex from 'virtual:realm-index';

export interface RealmProperties {
  name: string;
  /** [longitude, latitude] of the map label */
  label?: [number, number];
  /** Relative size, used to decide which labels and chips to show */
  area?: number;
  partOf?: string;
  color?: string;
}

export type Realm = Feature<Polygon | MultiPolygon, RealmProperties>;

export type RealmCollection = FeatureCollection<Polygon | MultiPolygon, RealmProperties> & {
  /** Overlays only: the border feature this detail layer stands in for */
  replaces?: string;
};

export interface Empire {
  name: string;
  valid?: [number, number][];
  summary?: string;
  sources: string[];
}

function byYear(files: Record<string, unknown>): Map<number, string> {
  return new Map(
    Object.entries(files)
      .map(([path, url]) => [Number(path.split('/').pop()!.replace('.geojson', '')), url as string] as const)
      .sort((a, b) => a[0] - b[0]),
  );
}

// Adding a file to data/ is enough: it is picked up here, with no list to update.
export const borderFiles = byYear(
  import.meta.glob('../../data/borders/*.geojson', { eager: true, query: '?url', import: 'default' }),
);
export const overlayFiles = byYear(
  import.meta.glob('../../data/overlays/*.geojson', { eager: true, query: '?url', import: 'default' }),
);

export const empires = new Map(
  Object.values(
    import.meta.glob<Empire>('../../data/empires/*.json', { eager: true, import: 'default' }),
  ).map((empire) => [empire.name, empire]),
);

export const years = [...borderFiles.keys()];

export const realmYears = new Map(Object.entries(realmIndex));

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const matches = (name: string, query: string) => !!name && plain(name).includes(plain(query.trim()));

/** Names that start with the query first, then the ones on the most maps. */
export function searchRealms(query: string, limit = 8) {
  const start = plain(query.trim());
  const rank = (name: string) => (plain(name).startsWith(start) ? 0 : 1);
  return [...realmYears.keys()]
    .filter((name) => matches(name, query))
    .sort((a, b) => rank(a) - rank(b) || realmYears.get(b)!.length - realmYears.get(a)!.length || a.localeCompare(b))
    .slice(0, limit);
}

/** The data does not say what kind of thing a shape is, so this goes by its name. */
export const isPeople = (name: string) => /hunter|gatherer|farmer|forager|pastoral|nomad|peoples?\b|tribes?\b|culture/i.test(name);

/** The largest realms on a map. */
export function largestRealms(borders: RealmCollection, limit = 8) {
  const totals = new Map<string, number>();
  for (const { properties: { name, area = 0 } } of borders.features) {
    if (name) totals.set(name, (totals.get(name) ?? 0) + area);
  }
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name]) => name);
}

export const formatYear = (year: number) => (year < 0 ? `${-year} BCE` : `${year || 1} CE`);

export function colorFor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 45% 62%)`;
}

export function isOutOfDate(name: string, year: number) {
  const valid = empires.get(name)?.valid;
  return !!valid && !valid.some(([from, to]) => year >= from && year <= to);
}

const cache = new Map<string, Promise<RealmCollection>>();

function load(url: string) {
  let request = cache.get(url);
  if (!request) {
    request = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`${response.status} loading ${url}`);
      return response.json() as Promise<RealmCollection>;
    });
    request.catch(() => cache.delete(url));
    cache.set(url, request);
  }
  return request;
}

export interface Snapshot {
  year: number;
  borders: RealmCollection;
  overlay?: RealmCollection;
}

/** Fetches the snapshot after this one ahead of time, so playback does not stall. */
function preloadAfter(year: number) {
  const next = years[years.indexOf(year) + 1];
  if (next !== undefined) load(borderFiles.get(next)!).catch(() => {});
}

/** Keeps returning the previous snapshot until the next one has arrived. */
export function useSnapshot(year: number) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let current = true;
    const overlayUrl = overlayFiles.get(year);
    Promise.all([load(borderFiles.get(year)!), overlayUrl ? load(overlayUrl) : undefined]).then(
      ([borders, overlay]) => {
        if (!current) return;
        setSnapshot({ year, borders, overlay });
        setError(undefined);
        preloadAfter(year);
      },
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
    };
  }, [year]);

  return { snapshot, error };
}
