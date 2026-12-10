import { useState } from 'react';
import InfoPanel, { LargestRealms } from './components/InfoPanel';
import Timeline from './components/Timeline';
import WorldMap, { type Focus } from './components/WorldMap';
import { snapshotFor, useSnapshot } from './lib/data';

export default function App() {
  const [year, setYear] = useState(100);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState('');
  const [focus, setFocus] = useState<Focus>();
  const [showDetail, setShowDetail] = useState(true);
  const { snapshot, error } = useSnapshot(snapshotFor(year));
  const shownYear = snapshot?.year ?? snapshotFor(year);

  const select = (name: string) => {
    setSelected(name);
    setDetail('');
  };

  return (
    <main className="bg-base-200 flex h-dvh flex-col gap-3 p-3">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-xl font-bold">Histomaps</h1>
        <p className="text-base-content/70 text-sm">Drag to move, scroll or pinch to zoom, select a realm for details</p>
      </header>

      <div className="border-base-300 relative isolate min-h-48 flex-1 overflow-hidden rounded-box border shadow-sm">
        <WorldMap
          snapshot={snapshot}
          year={year}
          selected={selected}
          focus={focus}
          showDetail={showDetail}
          onSelect={select}
          onSelectDetail={(name) => {
            setSelected('');
            setDetail(name);
          }}
        />
        {snapshot?.overlay && (
          <button
            className={`btn btn-sm absolute top-2 left-2 z-[1000] ${showDetail ? 'btn-primary' : ''}`}
            aria-pressed={showDetail}
            onClick={() => {
              setShowDetail(!showDetail);
              setDetail('');
            }}
          >
            HRE detail
          </button>
        )}
        {error && <div role="alert" className="alert alert-error absolute inset-x-2 top-14 z-[1000]">{error}</div>}
        <InfoPanel
          borders={snapshot?.borders}
          year={year}
          snapshotYear={shownYear}
          selected={selected}
          detail={detail}
          onClose={() => select('')}
        />
      </div>

      <div className="card bg-base-100 gap-3 p-3 shadow-sm">
        <Timeline year={year} snapshotYear={shownYear} onChange={setYear} />
        <LargestRealms
          borders={snapshot?.borders}
          selected={selected}
          onPick={(name, at) => {
            select(name);
            setFocus({ at });
          }}
        />
      </div>

      <footer className="text-base-content/60 text-xs">
        Borders: Historical Basemaps by A. Ourednik (GPL-3.0), simplified. Snapshots, not continuous; borders are approximate.
      </footer>
    </main>
  );
}
