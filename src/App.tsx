import { useCallback, useEffect, useMemo, useState } from 'react';
import Editor from './components/Editor';
import FilterDrawer from './components/FilterDrawer';
import { isPending, noteFor, SentNotice, useSent } from './components/Pending';
import type { Ranked } from './components/Matches';
import { asFeature } from './components/SideBySide';
import { RealmCard, YearCard } from './components/MapCards';
import ReviewPanel, { GAINED, LOST, reviewTarget, useReview } from './components/Review';
import SearchBar from './components/SearchBar';
import Timeline from './components/Timeline';
import WorldMap, { type Focus } from './components/WorldMap';
import { toGeometry, toPolygons, type Origin, type Polygons } from './lib/change';
import type { Session } from './lib/draft';
import { loadDraft } from './lib/storage';
import { sideBySide } from './lib/compare';
import { changedAreas } from './lib/geometry';
import { empires, formatYear, isPeople, matches, realmYears, useSnapshot, type Realm } from './lib/data';

const reviewing = reviewTarget();

export default function App() {
  const [showAfter, setShowAfter] = useState(true);
  /** Which of the changes under review is on screen */
  const [chosen, setChosen] = useState(0);
  const [year, setYear] = useState(100);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState('');
  const [focus, setFocus] = useState<Focus>();
  /** A search result waiting for its map to arrive */
  const [seeking, setSeeking] = useState('');
  const [query, setQuery] = useState('');
  const [showPeoples, setShowPeoples] = useState(true);
  const [showNames, setShowNames] = useState(true);
  const [showDetail, setShowDetail] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const { snapshot, error } = useSnapshot(year);
  const shownYear = snapshot?.year ?? year;
  /** The shape last clicked, which is the one an edit applies to */
  const [clicked, setClicked] = useState<Realm>();
  const [session, setSession] = useState<Session>();
  const [shape, setShape] = useState<Polygons>();
  const [note, setNote] = useState('');

  // typing only filters this map if something on it matches, rather than blanking it
  const searching = useMemo(
    () => !!query.trim() && !!snapshot?.borders.features.some((f) => matches(f.properties.name, query)),
    [snapshot, query],
  );

  const isMuted = useCallback(
    ({ properties: { name } }: Realm) => {
      if (name && name === selected) return false;
      if (searching) return !matches(name, query);
      return !showPeoples && isPeople(name);
    },
    [selected, searching, query, showPeoples],
  );

  const select = (name: string, realm?: Realm) => {
    setSelected(name);
    setClicked(realm);
    setDetail('');
  };

  const suggest = (from: Origin, original?: Realm) => {
    if (!snapshot || snapshot.year !== year) return;
    const next: Session = { year, from, original, index: original && snapshot.borders.features.indexOf(original) };
    next.draft = loadDraft(next);
    setShape(next.draft?.shape ?? (original && toPolygons(original.geometry)));
    setSession(next);
    setNote('');
    if (original) setFocus({ features: [original], beside: true });
  };

  /** The clicked shape, or for a search result the realm's largest */
  const shapeOf = (name: string) => {
    const features = snapshot?.borders.features ?? [];
    if (clicked && clicked.properties.name === name && features.includes(clicked)) return clicked;
    return features
      .filter((f) => f.properties.name === name)
      .sort((a, b) => (b.properties.area ?? 0) - (a.properties.area ?? 0))[0];
  };

  /** Another suggestion being set beside the one in the editor */
  const [compared, setCompared] = useState<Ranked>();
  const against = useCallback(
    (other: Ranked | undefined) =>
      other && session && snapshot && other.change.year === session.year
        ? sideBySide(snapshot.borders.features, other.change, shape, session.original && toPolygons(session.original.geometry))
        : undefined,
    [session, snapshot, shape],
  );
  const comparison = useMemo(() => against(compared), [against, compared]);

  const compare = (other?: Ranked) => {
    setCompared(other);
    const found = against(other);
    if (!found) return;
    // go to where either border differs from the map, as that is what there is to judge
    const { now, theirs } = found;
    let moved: Polygons[] = [];
    try {
      moved = [theirs, shape].flatMap((border) => (now && border ? Object.values(changedAreas(now, border)) : []));
    } catch {
      // the whole of both borders will do
    }
    const areas = moved.some((area) => area.length) ? moved : [theirs, shape ?? []];
    setFocus({ features: areas.filter((area) => area.length).map(asFeature), beside: true, maxZoom: 5 });
  };
  useEffect(() => setCompared(undefined), [session]);

  const { sent, add, discard, check } = useSent();
  /** The suggestion just submitted, which the notice over the map is about */
  const [justSent, setJustSent] = useState('');
  const noticed = sent.find((each) => each.data === justSent);
  const waiting = sent.filter(isPending).length;

  const review = useReview(reviewing, snapshot, setYear);
  const item = review.items[chosen];
  const side = showAfter ? 'after' : 'before';
  /** The map being reviewed, in place of the one on the site */
  const reviewed = useMemo(() => item?.maps && { year: item.year, borders: item.maps[side] }, [item, side]);

  /** Gained and lost land, only those that exist */
  const highlights = useMemo(
    () =>
      item?.changed &&
      [
        { shape: item.changed.added, color: GAINED },
        { shape: item.changed.removed, color: LOST },
      ].filter(({ shape }) => shape.length),
    [item],
  );

  useEffect(() => {
    if (item) setYear(item.year);
  }, [item]);

  // go to what changed, or to the whole realm when only its text did
  const onMap = snapshot?.year === item?.year;
  useEffect(() => {
    if (!item) return;
    const shown = item.after.length ? item.after : item.before;
    const realm = shown.length ? shown : onMap ? snapshot!.borders.features.filter((f) => f.properties.name === item.name) : [];
    if (!realm.length) return;
    const moved = highlights?.map(({ shape }) => ({ ...realm[0], geometry: toGeometry(shape) }));
    setFocus(moved?.length ? { features: moved, beside: true, maxZoom: 5 } : { features: realm, beside: true });
    // not on every new snapshot, only once the right year has arrived
  }, [item, highlights, onMap]);

  // mark the realm under review as chosen
  useEffect(() => {
    if (reviewing && item) setSelected(item[side][0]?.properties.name ?? item.name);
  }, [item, side]);

  const editing = useMemo(
    () => session && { original: session.original, initial: session.draft?.shape ?? (session.original && toPolygons(session.original.geometry)), onShape: setShape, onNote: setNote },
    [session],
  );

  const pick = (name: string) => {
    select(name);
    setQuery('');
    setSeeking(name);
    const on = realmYears.get(name)!;
    // stay on this map if the realm is on it, otherwise go to the closest one that has it
    setYear((now) => on.reduce((best, y) => (Math.abs(y - now) < Math.abs(best - now) ? y : best)));
  };

  useEffect(() => {
    if (!seeking || snapshot?.year !== year) return;
    setFocus({ features: snapshot.borders.features.filter((f) => f.properties.name === seeking) });
    setSeeking('');
  }, [seeking, snapshot, year]);

  return (
    <div className="drawer">
      <input type="checkbox" className="drawer-toggle" checked={filtersOpen} readOnly tabIndex={-1} aria-hidden />
      <div className="drawer-content">
        <main className="bg-base-200 flex h-dvh flex-col gap-3 p-3">
          <header className="flex items-center gap-3">
            <div className="indicator">
              {waiting > 0 && <span className="indicator-item badge badge-primary badge-xs">{waiting}</span>}
              <button
                className="btn btn-square btn-sm"
                aria-label={waiting ? `Open menu, ${waiting} pending` : 'Open filters'}
                aria-expanded={filtersOpen}
                aria-controls="filters"
                onClick={() => setFiltersOpen(true)}
              >
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
            <h1 className="text-lg font-bold">Histomaps</h1>
          </header>

          <div className="border-base-300 rounded-box relative isolate min-h-48 flex-1 overflow-hidden border shadow-sm">
            <WorldMap
              snapshot={reviewed ?? snapshot}
              version={item ? `${chosen} ${side}` : ''}
              highlights={showAfter ? highlights : undefined}
              compare={comparison}
              year={reviewed?.year ?? shownYear}
              selected={selected}
              focus={focus}
              showDetail={showDetail}
              showNames={showNames}
              isMuted={isMuted}
              editing={editing}
              onSuggest={
                reviewing || session
                  ? undefined
                  : (realm) => {
                      select(realm?.properties.name ?? '', realm);
                      suggest('Map menu', realm);
                    }
              }
              onSelect={select}
              onSelectDetail={(name) => {
                setSelected('');
                setDetail(name);
              }}
            />
            <YearCard year={year} />
            {noticed && !session && !reviewing && (
              <SentNotice record={noticed} onCheck={() => void check().catch(() => {})} onDiscard={() => discard(noticed)} onHide={() => setJustSent('')} />
            )}
            {reviewing ? (
              <ReviewPanel
                target={reviewing}
                review={review}
                chosen={chosen}
                onChoose={(index) => {
                  setChosen(index);
                  setShowAfter(true);
                }}
                showAfter={showAfter}
                onShowAfter={setShowAfter}
              />
            ) : session ? (
              <Editor
                key={`${session.year} ${session.index ?? 'new'}`}
                session={session}
                card={empires.get(session.original?.properties.name ?? '')}
                shape={shape}
                onMap={snapshot?.borders.features.map((f) => f.properties.name) ?? []}
                compared={compared?.number}
                shown={!!comparison}
                onCompare={compare}
                note={note}
                onClose={() => setSession(undefined)}
                onSent={(record) => {
                  add(record);
                  setJustSent(record.data);
                  setSession(undefined);
                }}
              />
            ) : (
              <RealmCard
                borders={snapshot?.borders}
                year={shownYear}
                selected={selected}
                detail={detail}
                onClose={() => select('')}
                onSuggest={() => suggest('Realm card', shapeOf(selected))}
                note={noteFor(sent, selected, shownYear)}
              />
            )}
            <p className="bg-base-100/80 absolute right-0 bottom-0 z-[1000] max-w-md rounded-tl-lg px-2 py-1 text-right text-[10px] leading-tight">
              Borders: Historical Basemaps by A. Ourednik (GPL-3.0), simplified. Snapshots, not continuous; borders are approximate.
            </p>
            {error && <div role="alert" className="alert alert-error absolute inset-x-2 top-24 z-[1001]">{error}</div>}
          </div>

          {/* hidden while editing, so the map cannot change year underneath a suggestion */}
          {!session && !reviewing && (
            <div className="card bg-base-100 gap-2 p-3 shadow-sm">
              <Timeline year={year} onChange={setYear} ready={snapshot?.year === year || !!error} />
              <SearchBar query={query} borders={snapshot?.borders} year={year} onQuery={setQuery} onPick={pick} />
            </div>
          )}
        </main>
      </div>

      <FilterDrawer
        open={filtersOpen}
        onClose={closeFilters}
        showPeoples={showPeoples}
        onShowPeoples={setShowPeoples}
        showNames={showNames}
        onShowNames={setShowNames}
        showDetail={showDetail}
        onShowDetail={(show) => {
          setShowDetail(show);
          setDetail('');
        }}
        hasDetail={!!snapshot?.overlay}
        sent={sent}
        onDiscard={discard}
        reportAbout={`${selected || 'Map'}, ${formatYear(year)}`}
      />
    </div>
  );
}
