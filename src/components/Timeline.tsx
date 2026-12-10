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

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => onChange(after), 700);
    return () => clearInterval(timer);
  }, [playing, onChange]);

  // keep the current stop in view when the timeline is wider than the screen
  useEffect(() => {
    const scroller = list.current;
    const stop = scroller?.children[years.indexOf(year)] as HTMLElement | undefined;
    if (!scroller || !stop) return;
    scroller.scrollTo({ left: stop.offsetLeft + stop.offsetWidth / 2 - scroller.clientWidth / 2, behavior: 'smooth' });
  }, [year]);

  const choose = (to: number) => {
    setPlaying(false);
    onChange(() => to);
  };

  // Mouse and pen scrub by dragging; touch keeps its usual swipe and tap.
  const scrub = (event: PointerEvent<HTMLUListElement>) => {
    if (event.pointerType === 'touch' || !(event.buttons & 1)) return;
    const stops = [...event.currentTarget.children];
    const index = stops.findIndex((stop) => event.clientX < stop.getBoundingClientRect().right);
    choose(years[index < 0 ? years.length - 1 : index]);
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
    <section aria-label="Timeline" className="flex items-center gap-3">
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

      <ul
        ref={list}
        className="timeline timeline-horizontal relative min-w-0 flex-1 px-5 cursor-pointer overflow-x-auto select-none [scrollbar-width:none]"
        onPointerDown={scrub}
        onPointerMove={scrub}
        onKeyDown={step}
      >
        {years.map((stop, i) => {
          const current = stop === year;
          const line = (reached: boolean) => <hr className={reached ? 'bg-primary' : ''} />;
          return (
            <li key={stop} className="min-w-9 flex-1">
              {i > 0 && line(stop <= year)}
              {/* labels alternate above and below, and take no width of their own */}
              <div className={`${i % 2 ? 'timeline-end' : 'timeline-start'} flex w-0 justify-center justify-self-center text-xs`}>
                <span className={`whitespace-nowrap ${current ? 'text-base-content font-bold' : 'text-base-content/60'}`}>
                  {formatYear(stop).replace(' CE', '')}
                </span>
              </div>
              <div className="timeline-middle">
                <button
                  className={`block cursor-pointer rounded-full transition-all ${
                    current ? 'bg-primary ring-primary/30 size-4 ring-4' : stop < year ? 'bg-primary size-2.5' : 'bg-base-300 size-2.5'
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
