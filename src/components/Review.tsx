import { useEffect, useMemo, useState } from 'react';
import { applyToMap, changeInIssue, checkCard, decode, formatYear, REPO, toPolygons, type Change } from '../lib/change';
import { cardRows, compareData, readFeatures, type DataFile, type Entry, type Row } from '../lib/compare';
import { empires, realmYears, years, type RealmCollection, type Snapshot } from '../lib/data';
import { changedAreas } from '../lib/geometry';
import { readIssue, readPull } from '../lib/github';
import type { Status } from '../lib/suggestions';

/** The colours of land gained and lost, here and on the map. */
export const GAINED = '#16a34a';
export const LOST = '#dc2626';

/** What a `?review=12` or `?pr=12` link asks for. */
export function reviewTarget() {
  const query = new URLSearchParams(location.search);
  const pull = Number(query.get('pr'));
  if (pull) return { kind: 'pr' as const, number: pull };
  const issue = Number(query.get('review'));
  return issue ? { kind: 'suggestion' as const, number: issue } : undefined;
}

export type Target = NonNullable<ReturnType<typeof reviewTarget>>;

/** One realm to look at, with the maps to draw it on. */
export interface Item extends Entry {
  year: number;
  /** Absent when the map itself is the same before and after */
  maps?: { before: RealmCollection; after: RealmCollection };
}

export interface Review {
  items: Item[];
  loading: boolean;
  problem?: string;
  /** Suggestions only: where the contributor says it comes from */
  source?: { source: string; credit: string };
  /** Pull requests only: changed files with nothing to show here */
  skipped: string[];
  /** Suggestions only: what became of it */
  status: Status;
}

const collection = (features: RealmCollection['features']): RealmCollection => ({ type: 'FeatureCollection', features });

const explain = (error: Error) => {
  // fetch fails with a TypeError when there is no connection
  if (error instanceof TypeError) return 'Could not reach GitHub. Check your connection and try again.';
  return error.name === 'ZodError' || error instanceof SyntaxError ? 'The change could not be read.' : error.message;
};

/** The one item of a suggestion, once its map has loaded. */
function suggestionItem(change: Change, snapshot: Snapshot): Item {
  const { feature, index } = applyToMap(snapshot.borders.features, change);
  checkCard(empires.get(change.target?.name ?? change.name), change);
  const features = [...snapshot.borders.features];
  const before = index === undefined ? undefined : features[index];
  features.splice(index ?? features.length, index === undefined ? 0 : 1, feature);
  return {
    name: change.name,
    year: change.year,
    rows: cardRows(change, before, empires),
    shape: !before ? 'new' : change.shape ? 'changed' : 'same',
    changed: change.shape && changedAreas(before && toPolygons(before.geometry), toPolygons(feature.geometry)),
    before: before ? [before] : [],
    after: [feature],
    maps: { before: snapshot.borders, after: collection(features) },
  };
}

/** The items of a pull request. */
function pullItems(files: DataFile[]): { items: Item[]; skipped: string[] } {
  const { entries, skipped } = compareData(files, empires);
  const items = entries.map((entry) => {
    const file = entry.year === undefined ? undefined : files.find((f) => f.path === `data/borders/${entry.year}.geojson`);
    // a card applies to every year, so show it on a map the realm is on
    const year = entry.year ?? realmYears.get(entry.name)?.[0] ?? years[0];
    return { ...entry, year, maps: file && { before: collection(readFeatures(file.before)), after: collection(readFeatures(file.after)) } };
  });
  return { items, skipped };
}

/**
 * Loads what is under review. `snapshot` is the map on screen, which a
 * suggestion is applied to.
 */
export function useReview(target: Target | undefined, snapshot: Snapshot | undefined, goToYear: (year: number) => void): Review {
  const [change, setChange] = useState<Change>();
  const [pull, setPull] = useState<{ items: Item[]; skipped: string[] }>();
  const [problem, setProblem] = useState<string>();
  const [status, setStatus] = useState<Status>('open');

  useEffect(() => {
    if (!target) return;
    let current = true;
    const load = async () => {
      if (target.kind === 'pr') {
        const { files, others } = await readPull(target.number);
        const read = pullItems(files);
        if (current) setPull({ items: read.items, skipped: [...read.skipped, ...others] });
      } else {
        const issue = await readIssue(target.number);
        if (!current) return;
        setStatus(issue.status);
        // once approved it may already be part of the map, with no before and after left to show
        if (issue.status === 'approved') return;
        const read = await decode(changeInIssue(issue.body));
        if (!years.includes(read.year)) throw new Error('This suggestion is for a map that does not exist.');
        if (!current) return;
        setChange(read);
        goToYear(read.year);
      }
    };
    load().catch((error: Error) => current && setProblem(explain(error)));
    return () => {
      current = false;
    };
  }, [target, goToYear]);

  const applied = useMemo(() => {
    if (!change || snapshot?.year !== change.year) return {};
    try {
      return { item: suggestionItem(change, snapshot) };
    } catch (error) {
      return { problem: (error as Error).message };
    }
  }, [change, snapshot]);

  return useMemo(
    () => ({
      items: pull?.items ?? (applied.item ? [applied.item] : []),
      skipped: pull?.skipped ?? [],
      source: change && { source: change.source, credit: change.credit },
      problem: problem ?? applied.problem,
      status,
      loading: !pull && !applied.item && !problem && !applied.problem && status !== 'approved',
    }),
    [pull, applied, change, problem, status],
  );
}

/** One side of the card, with the fields the change touches picked out. */
function Card({ rows, side }: { rows: Row[]; side: 'before' | 'after' }) {
  return (
    <dl className="border-base-300 rounded-box flex flex-col gap-1 border p-2">
      {rows.map((row) => {
        const touched = row.before !== row.after;
        return (
          <div key={row.label} className={`rounded px-1.5 py-0.5 ${touched ? (side === 'after' ? 'bg-success/25' : 'bg-error/20') : ''}`}>
            <dt className="text-base-content/60 text-xs">
              {row.label}
              {touched && (row.before ? ' · changed' : ' · added')}
            </dt>
            <dd className={`break-words whitespace-pre-line ${row.label === 'Name' ? 'text-base font-bold' : ''}`}>{row[side] || '—'}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="size-3 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

const what = { same: 'text only, the map is the same', new: 'new realm', removed: 'removed', changed: 'border changed' };

interface Props {
  target: Target;
  review: Review;
  chosen: number;
  onChoose: (index: number) => void;
  showAfter: boolean;
  onShowAfter: (after: boolean) => void;
}

export default function ReviewPanel({ target, review: { items, loading, problem, source, skipped, status }, chosen, onChoose, showAfter, onShowAfter }: Props) {
  const pull = target.kind === 'pr';
  const item = items[chosen];
  const side = showAfter ? 'after' : 'before';
  const absent = item && (showAfter ? item.shape === 'removed' : item.shape === 'new');

  return (
    <aside aria-label="Review a change" className="card bg-base-100 absolute inset-x-2 bottom-2 z-[1002] max-h-[55%] shadow-xl sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-auto sm:max-h-[calc(100%-1.5rem)] sm:w-80">
      <div className="flex min-h-0 flex-col gap-2 overflow-auto p-3 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">
            {pull ? 'Pull request' : 'Suggestion'} #{target.number}
          </h2>
          <a className="link text-xs" href={location.pathname}>
            Close
          </a>
        </div>
        {status === 'approved' && <p role="status" className="alert alert-success py-2">This suggestion was approved. Approved changes reach the map each Sunday.</p>}
        {status === 'closed' && <p role="status" className="alert py-2">This suggestion was closed without being approved.</p>}
        {problem && <p role="alert" className="alert alert-warning py-2">{problem}</p>}
        {loading && <span className="loading loading-dots" />}
        {pull && !loading && !problem && !items.length && <p>This pull request does not change any map or card.</p>}
        {items.length > 1 && (
          <label className="flex flex-col gap-1">
            <span className="text-base-content/70 text-xs">
              Change {chosen + 1} of {items.length}
            </span>
            <select className="select select-sm w-full" value={chosen} onChange={(event) => onChoose(Number(event.target.value))}>
              {items.map((each, i) => (
                <option key={i} value={i}>
                  {each.name || 'Unnamed area'} · {formatYear(each.year)}
                </option>
              ))}
            </select>
          </label>
        )}
        {item && (
          <>
            <div role="tablist" className="tabs tabs-box tabs-sm shrink-0">
              {[false, true].map((after) => (
                <button key={String(after)} role="tab" aria-selected={showAfter === after} className={`tab flex-1 ${showAfter === after ? 'tab-active' : ''}`} onClick={() => onShowAfter(after)}>
                  {after ? 'After' : 'Before'}
                </button>
              ))}
            </div>
            <p className="text-base-content/70">
              {formatYear(item.year)} map · {what[item.shape]}
            </p>
            {item.changed && showAfter && (
              <p className="flex gap-3 text-xs">
                {item.changed.added.length > 0 && <Swatch color={GAINED} label="Land added" />}
                {item.changed.removed.length > 0 && <Swatch color={LOST} label="Land removed" />}
              </p>
            )}
            {absent ? <p>{showAfter ? 'No longer on the map.' : 'Not on the map yet.'}</p> : <Card rows={item.rows} side={side} />}
          </>
        )}
        {source && (
          <div className="bg-base-200 rounded-box p-2 text-xs break-words">
            <p>
              <b>Source given:</b> {source.source}
            </p>
            {source.credit && <p>From {source.credit}</p>}
          </div>
        )}
        {skipped.length > 0 && (
          <p className="text-base-content/70 text-xs">
            {skipped.length} other {skipped.length === 1 ? 'file is' : 'files are'} not shown here. See {skipped.length === 1 ? 'it' : 'them'} on GitHub.
          </p>
        )}
        <a className="btn btn-primary btn-sm shrink-0" href={`https://github.com/${REPO}/${pull ? 'pull' : 'issues'}/${target.number}`}>
          Back to GitHub
        </a>
        {status === 'open' && (
          <p className="text-base-content/70 text-xs">
            {pull ? (
              'A map maintainer merges or closes it on GitHub.'
            ) : (
              <>
                A map maintainer can approve it by commenting <b>approve</b> on GitHub, or turn it down by closing the issue. Approved changes reach the map each Sunday.
              </>
            )}
          </p>
        )}
      </div>
    </aside>
  );
}
