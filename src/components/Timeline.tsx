import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatYear, years } from '../lib/data';

interface Props {
  year: number;
  onChange: (update: (year: number) => number) => void;
}

const after = (year: number) => years[(years.indexOf(year) + 1) % years.length];

/** daisyUI's timeline, made into a control: one stop per map, click or drag to scrub. */
export default function Timeline({ year, onChange }: Props) {
  const [playing, setPlaying] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  /** Label every stop, or only every few when they are close together */
  const [stride, setStride] = useState(1);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => onChange(after), 700);
    return () => clearInterval(timer);
  }, [playing, onChange]);

  // the whole timeline always fits the width, so labels thin out on narrow screens
  useEffect(() => {
    const track = list.current!;
    const measure = () => setStride(Math.max(1, Math.ceil(30 / (track.clientWidth / years.length))));
    const watcher = new ResizeObserver(measure);
    watcher.observe(track);
    return () => watcher.disconnect();
  }, []);

  const choose = (to: number) => {
    setPlaying(false);
    onChange(() => to);
  };

  const scrub = (event: PointerEvent<HTMLUListElement>) => {
    if (!(event.buttons & 1)) return;
    const stops = [...event.currentTarget.children];
    const index = stops.findIndex((stop) => event.clientX < stop.getBoundingClientRect().right);
    choose(years[index < 0 ? years.length - 1 : index]);
  };

  /** Keeps the drag going when the pointer or finger strays off the timeline. */
  const press = (event: PointerEvent<HTMLUListElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    scrub(event);
  };

  const step = (event: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const index = Math.min(years.length - 1, Math.max(0, years.indexOf(year) + move));
    choose(years[index]);
    (list.current?.children[index].querySelector('button') as HTMLButtonElement).focus({ preventScroll: true });
  };

  return (
    <section aria-label="Timeline" className="flex items-center gap-2 sm:gap-3">
      <button
        className="btn btn-circle btn-primary btn-sm sm:btn-md shrink-0"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => setPlaying(!playing)}
      >
        <span className={`swap swap-rotate ${playing ? 'swap-active' : ''}`} aria-hidden>
          <svg className="swap-on size-5 fill-current" viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
          <svg className="swap-off size-5 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
        </span>
      </button>

      <ul
        ref={list}
        className="timeline timeline-horizontal relative min-w-0 flex-1 cursor-pointer touch-none px-4 select-none sm:px-5"
        onPointerDown={press}
        onPointerMove={scrub}
        onKeyDown={step}
      >
        {years.map((stop, i) => {
          const current = stop === year;
          // the current year is always labelled, and its close neighbours make way for it
          const labelled = current || (i % stride === 0 && Math.abs(i - years.indexOf(year)) >= stride);
          const below = Math.round(i / stride) % 2 === 1;
          const line = (reached: boolean) => <hr className={reached ? 'bg-primary' : ''} />;
          return (
            <li key={stop} className="min-w-0 flex-1">
              {i > 0 && line(stop <= year)}
              {/* labels alternate above and below, and take no width of their own */}
              <div className={`${below ? 'timeline-end' : 'timeline-start'} flex w-0 justify-center justify-self-center text-xs`}>
                <span className={`whitespace-nowrap ${current ? 'text-base-content font-bold' : 'text-base-content/60'} ${labelled ? '' : 'invisible'}`}>
                  {formatYear(stop).replace(' CE', '')}
                </span>
              </div>
              <div className="timeline-middle">
                {/* the current stop grows without taking more room, so nothing shifts while scrubbing */}
                <button
                  className={`block size-1 cursor-pointer rounded-full transition-transform sm:size-2.5 ${
                    current ? 'bg-primary ring-primary/30 relative z-10 scale-[3] ring-2 sm:scale-150 sm:ring-3' : stop < year ? 'bg-primary' : 'bg-base-300'
                  }`}
                  aria-label={formatYear(stop)}
                  aria-current={current ? 'step' : undefined}
                  tabIndex={current ? 0 : -1}
                  onClick={() => choose(stop)}
                />
              </div>
              {i < years.length - 1 && line(stop < year)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
