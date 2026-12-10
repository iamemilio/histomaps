import { useEffect, useState } from 'react';
import { formatYear, years } from '../lib/data';

const first = years[0];
const last = years[years.length - 1];
const ticks = [first, 500, 1000, last].filter((year, i, all) => year >= first && year <= last && all.indexOf(year) === i);

interface Props {
  year: number;
  snapshotYear: number;
  onChange: (update: (year: number) => number) => void;
}

export default function Timeline({ year, snapshotYear, onChange }: Props) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => onChange((y) => (y >= last ? first : Math.min(y + 10, last))), 140);
    return () => clearInterval(timer);
  }, [playing, onChange]);

  const gap = Math.abs(year - snapshotYear);
  const previous = years.findLast((y) => y < year);
  const next = years.find((y) => y > year);
  const jump = (to: number) => {
    setPlaying(false);
    onChange(() => to);
  };

  return (
    <section aria-label="Timeline">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <div className="text-3xl font-bold tabular-nums" data-testid="year">{formatYear(year)}</div>
          <div className="text-base-content/70 text-xs">
            borders c. {formatYear(snapshotYear)}
            {gap > 25 && <span className="badge badge-warning badge-sm ml-2">⚠ nearest snapshot is {gap} years away</span>}
          </div>
        </div>
        <div className="join">
          <button className="btn btn-sm join-item" disabled={previous === undefined} onClick={() => jump(previous!)}>
            ‹ Earlier map
          </button>
          <button className="btn btn-sm btn-primary join-item w-20" onClick={() => setPlaying(!playing)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button className="btn btn-sm join-item" disabled={next === undefined} onClick={() => jump(next!)}>
            Later map ›
          </button>
        </div>
      </div>
      <input
        type="range"
        className="range range-primary range-sm mt-3 w-full"
        aria-label="Year"
        aria-valuetext={formatYear(year)}
        min={first}
        max={last}
        step={10}
        value={year}
        onChange={(event) => jump(Number(event.target.value))}
      />
      <div className="text-base-content/60 relative mx-2 h-4 text-xs" aria-hidden>
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
            style={{ left: `${((tick - first) / (last - first)) * 100}%` }}
          >
            {formatYear(tick)}
          </span>
        ))}
      </div>
    </section>
  );
}
