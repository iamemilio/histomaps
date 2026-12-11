import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatYear, years } from '../lib/data';
import { dragged, slide, stopWidth } from '../lib/track';

interface Props {
  year: number;
  onChange: (update: (year: number) => number) => void;
}

const after = (year: number) => years[(years.indexOf(year) + 1) % years.length];

/**
 * daisyUI's timeline, made into a control: one stop per map. Drag anywhere along
 * it or press a stop. The track slides by itself to keep the marker in view; it
 * cannot be scrolled separately.
 */
export default function Timeline({ year, onChange }: Props) {
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [view, setView] = useState(0);
  const drag = useRef<{ x: number; index: number; moved: boolean }>(undefined);

  const index = years.indexOf(year);
  const stop = stopWidth(view, years.length);
  const offset = slide(index, stop, years.length, view);
  const hidden = stop * years.length - view - offset;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => onChange(after), 700);
    return () => clearInterval(timer);
  }, [playing, onChange]);

  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setView(entry.contentRect.width));
    watcher.observe(frame.current!);
    return () => watcher.disconnect();
  }, []);

  const choose = (to: number) => {
    setPlaying(false);
    onChange(() => to);
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // keeps the drag going when the pointer or finger strays off the timeline
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, index, moved: false };
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held) return;
    const distance = event.clientX - held.x;
    held.moved ||= Math.abs(distance) > 5;
    if (held.moved) choose(years[dragged(held.index, distance, stop, years.length)]);
  };

  /** A press that never moved picks the stop under it. */
  const release = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    drag.current = undefined;
    if (!held || held.moved) return;
    const under = Math.floor((event.clientX - list.current!.getBoundingClientRect().left) / stop);
    choose(years[Math.min(years.length - 1, Math.max(0, under))]);
  };

  const step = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const next = Math.min(years.length - 1, Math.max(0, index + by));
    choose(years[next]);
    (list.current?.children[next].querySelector('button') as HTMLButtonElement).focus({ preventScroll: true });
  };

  // fade whichever edge has more years beyond it
  const fade = `linear-gradient(to right, ${offset > 1 ? 'transparent, black 2rem' : 'black'}, ${hidden > 1 ? 'black calc(100% - 2rem), transparent' : 'black'})`;

  return (
    <section aria-label="Timeline" className="flex items-center gap-2 sm:gap-3">
      <button
        className="btn btn-circle btn-primary shrink-0"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => setPlaying(!playing)}
      >
        <span className={`swap swap-rotate ${playing ? 'swap-active' : ''}`} aria-hidden>
          <svg className="swap-on size-5 fill-current" viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
          <svg className="swap-off size-5 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
        </span>
      </button>

      <div
        ref={frame}
        className="min-w-0 flex-1 cursor-pointer touch-none overflow-clip py-1 select-none"
        style={{ maskImage: fade }}
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={() => (drag.current = undefined)}
        onKeyDown={step}
      >
        <ul
          ref={list}
          className="timeline timeline-horizontal relative w-max transition-transform duration-150 motion-reduce:transition-none"
          style={{ transform: `translateX(${-offset}px)` }}
        >
          {years.map((each, i) => {
            const current = each === year;
            const line = (reached: boolean) => <hr className={reached ? 'bg-primary' : ''} />;
            return (
              <li key={each} className="shrink-0" style={{ width: stop }}>
                {i > 0 && line(each <= year)}
                {/* labels alternate above and below, and take no width of their own */}
                <div className={`${i % 2 ? 'timeline-end' : 'timeline-start'} flex w-0 justify-center justify-self-center text-sm`}>
                  <span className={`whitespace-nowrap ${current ? 'text-base-content font-bold' : 'text-base-content/70'}`}>
                    {formatYear(each).replace(' CE', '')}
                  </span>
                </div>
                <div className="timeline-middle">
                  {/* the current stop grows without taking more room, so nothing shifts while scrubbing */}
                  <button
                    className={`block size-3 cursor-pointer rounded-full transition-transform ${
                      current ? 'bg-primary ring-primary/30 relative z-10 scale-[1.8] ring-3' : each < year ? 'bg-primary' : 'bg-base-300'
                    }`}
                    aria-label={formatYear(each)}
                    aria-current={current ? 'step' : undefined}
                    tabIndex={current ? 0 : -1}
                    // pointers are handled above; this is for the keyboard and screen readers
                    onClick={(event) => event.detail === 0 && choose(each)}
                  />
                </div>
                {i < years.length - 1 && line(each < year)}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
