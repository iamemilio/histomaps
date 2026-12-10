import { useCallback, useEffect, useMemo, useState } from 'react';
import FilterDrawer from './components/FilterDrawer';
import { RealmCard, YearCard } from './components/MapCards';
import SearchBar from './components/SearchBar';
import Timeline from './components/Timeline';
import WorldMap, { type Focus } from './components/WorldMap';
import { isPeople, matches, realmYears, useSnapshot, type Realm } from './lib/data';

export default function App() {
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

  const select = (name: string) => {
    setSelected(name);
    setDetail('');
  };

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
              snapshot={snapshot}
              year={shownYear}
              selected={selected}
              focus={focus}
              showDetail={showDetail}
              showNames={showNames}
              isMuted={isMuted}
              onSelect={select}
              onSelectDetail={(name) => {
                setSelected('');
                setDetail(name);
              }}
            />
            <YearCard year={year} />
            <RealmCard
              borders={snapshot?.borders}
              year={shownYear}
              selected={selected}
              detail={detail}
              onClose={() => select('')}
            />
            <p className="bg-base-100/80 absolute right-0 bottom-0 z-[1000] max-w-md rounded-tl-lg px-2 py-1 text-right text-[10px] leading-tight">
              Borders: Historical Basemaps by A. Ourednik (GPL-3.0), simplified. Snapshots, not continuous; borders are approximate.
            </p>
            {error && <div role="alert" className="alert alert-error absolute inset-x-2 top-24 z-[1001]">{error}</div>}
          </div>

          <div className="card bg-base-100 gap-2 p-3 shadow-sm">
            <Timeline year={year} onChange={setYear} />
            <SearchBar query={query} borders={snapshot?.borders} year={year} onQuery={setQuery} onPick={pick} />
          </div>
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
      />
    </div>
  );
}
