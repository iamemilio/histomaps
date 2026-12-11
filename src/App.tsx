import { useCallback, useEffect, useMemo, useState } from 'react';
import Editor from './components/Editor';
import FilterDrawer from './components/FilterDrawer';
import { RealmCard, YearCard } from './components/MapCards';
import ReviewPanel, { preview, reviewNumber, useSuggestion } from './components/Review';
import SearchBar from './components/SearchBar';
import Timeline from './components/Timeline';
import WorldMap, { type Focus } from './components/WorldMap';
import { toPolygons, type Polygons } from './lib/change';
import type { Session } from './lib/draft';
import { loadDraft } from './lib/storage';
import { empires, formatYear, isPeople, matches, realmYears, useSnapshot, type Realm } from './lib/data';

const reviewing = reviewNumber();

export default function App() {
  const suggestion = useSuggestion(reviewing);
  const [showAfter, setShowAfter] = useState(true);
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

  const suggest = (original?: Realm) => {
    if (!snapshot || snapshot.year !== year) return;
    const next: Session = { year, original, index: original && snapshot.borders.features.indexOf(original) };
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

  const review = useMemo(() => preview(snapshot, suggestion.change), [snapshot, suggestion.change]);
  const reviewed = showAfter ? review.after : review.before;

  useEffect(() => {
    if (suggestion.change) setYear(suggestion.change.year);
  }, [suggestion.change]);

  // look at the shape under review, and mark it as chosen
  useEffect(() => {
    const shown = review.after ?? review.before;
    if (shown) setFocus({ features: [shown], beside: true });
  }, [review]);
  useEffect(() => {
    if (reviewing) setSelected(reviewed?.properties.name ?? '');
  }, [reviewed]);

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
            <button
              className="btn btn-square btn-sm"
              aria-label="Open filters"
              aria-expanded={filtersOpen}
              aria-controls="filters"
              onClick={() => setFiltersOpen(true)}
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <h1 className="text-lg font-bold">Histomaps</h1>
          </header>

          <div className="border-base-300 rounded-box relative isolate min-h-48 flex-1 overflow-hidden border shadow-sm">
            <WorldMap
              snapshot={reviewing && showAfter ? (review.snapshot ?? snapshot) : snapshot}
              version={reviewing ? (showAfter && review.snapshot ? 'after' : 'before') : ''}
              year={shownYear}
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
                      suggest(realm);
                    }
              }
              onSelect={select}
              onSelectDetail={(name) => {
                setSelected('');
                setDetail(name);
              }}
            />
            <YearCard year={year} />
            {reviewing ? (
              <ReviewPanel
                number={reviewing}
                change={suggestion.change}
                problem={suggestion.problem ?? review.problem}
                showAfter={showAfter}
                onShowAfter={setShowAfter}
              />
            ) : session ? (
              <Editor
                key={`${session.year} ${session.index ?? 'new'}`}
                session={session}
                card={empires.get(session.original?.properties.name ?? '')}
                shape={shape}
                note={note}
                onClose={() => setSession(undefined)}
              />
            ) : (
              <RealmCard
                borders={snapshot?.borders}
                year={shownYear}
                selected={selected}
                detail={detail}
                onClose={() => select('')}
                onSuggest={() => suggest(shapeOf(selected))}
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
              <Timeline year={year} onChange={setYear} />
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
        reportAbout={`${selected || 'Map'}, ${formatYear(year)}`}
      />
    </div>
  );
}
