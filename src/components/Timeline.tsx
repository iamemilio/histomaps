import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { formatYear, years } from '../lib/data';
import { nearest, reveal } from '../lib/track';

interface Props {
  year: number;
  onChange: (update: (year: number) => number) => void;
  /** The map for this year is on screen */
  ready: boolean;
}

const after = (year: number) => years[(years.indexOf(year) + 1) % years.length];
const short = (year: number) => formatYear(year).replace(' CE', '');

/** Where an arrow key goes from stop `from`, if it is one. */
function arrowed(event: KeyboardEvent, from: number) {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!by) return undefined;
  event.preventDefault();
  return Math.min(years.length - 1, Math.max(0, from + by));
}

const fingers = matchMedia('(pointer: coarse)');
const watchPointer = (changed: () => void) => {
  fingers.addEventListener('change', changed);
  return () => fingers.removeEventListener('change', changed);
};

const NO_SCROLLBAR = '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/** One stop per map: a strip to click with a mouse, a wheel to turn with a finger. */
export default function Timeline({ year, onChange, ready }: Props) {
  const [playing, setPlaying] = useState(false);
  const touch = useSyncExternalStore(watchPointer, () => fingers.matches);

  // each step waits for its map, or a slow connection leaves the old map up while the years run on
  useEffect(() => {
    if (!playing || !ready) return;
    const timer = setTimeout(() => onChange(after), 700);
    return () => clearTimeout(timer);
  }, [playing, ready, year, onChange]);

  const pause = useCallback(() => setPlaying(false), []);
  const choose = useCallback(
    (to: number) => {
      pause();
      onChange(() => to);
    },
    [pause, onChange],
  );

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

      {touch ? <Wheel year={year} choose={choose} onHold={pause} /> : <Strip year={year} choose={choose} />}
    </section>
  );
}

interface TrackProps {
  year: number;
  choose: (year: number) => void;
}

/**
 * For a mouse: daisyUI's timeline. The wheel slides it along without changing
 * the map, and a click on a year goes there.
 */
function Strip({ year, choose }: TrackProps) {
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef(false);
  /** Which edges have more years beyond them */
  const [more, setMore] = useState('');
  const index = years.indexOf(year);

  const measure = useCallback(() => {
    const { scrollLeft, scrollWidth, clientWidth } = frame.current!;
    setMore(`${scrollLeft > 1 ? 'left' : ''} ${scrollLeft < scrollWidth - clientWidth - 1 ? 'right' : ''}`);
  }, []);

  useEffect(() => {
    const element = frame.current!;
    const turn = (event: WheelEvent) => {
      // an ordinary mouse wheel only turns up and down, so that goes sideways
      event.preventDefault();
      const by = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      // some browsers count in lines rather than pixels
      element.scrollLeft += by * (event.deltaMode === 1 ? 40 : 1);
    };
    // React's own wheel handler cannot stop the page from scrolling too
    element.addEventListener('wheel', turn, { passive: false });
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => {
      element.removeEventListener('wheel', turn);
      watcher.disconnect();
    };
  }, [measure]);

  // bring the chosen year into sight when playing, searching or arrows move it
  useEffect(() => {
    const element = frame.current!;
    const to = reveal(index, element.scrollWidth / years.length, years.length, element.clientWidth, element.scrollLeft);
    if (to !== undefined) element.scrollTo({ left: to, behavior: shown.current ? 'smooth' : 'auto' });
    shown.current = true;
  }, [index]);

  const step = (event: KeyboardEvent) => {
    const next = arrowed(event, index);
    if (next === undefined) return;
    choose(years[next]);
    (list.current!.children[next].querySelector('button') as HTMLButtonElement).focus({ preventScroll: true });
  };

  const fade = `linear-gradient(to right, ${more.includes('left') ? 'transparent, black 2rem' : 'black'}, ${more.includes('right') ? 'black calc(100% - 2rem), transparent' : 'black'})`;

  return (
    <div ref={frame} className={`min-w-0 flex-1 overflow-x-auto py-1 select-none ${NO_SCROLLBAR}`} style={{ maskImage: fade }} onScroll={measure} onKeyDown={step}>
      <ul ref={list} className="timeline timeline-horizontal relative w-max min-w-full">
        {years.map((each, i) => {
          const current = each === year;
          const line = (reached: boolean) => <hr className={reached ? 'bg-primary' : ''} />;
          return (
            <li key={each} className="group shrink-0 grow basis-16 cursor-pointer" onClick={() => choose(each)}>
              {i > 0 && line(each <= year)}
              {/* labels alternate above and below, and take no width of their own */}
              <div className={`${i % 2 ? 'timeline-end' : 'timeline-start'} flex w-0 justify-center justify-self-center text-sm`}>
                <span className={`group-hover:text-base-content whitespace-nowrap ${current ? 'text-base-content font-bold' : 'text-base-content/70'}`}>
                  {short(each)}
                </span>
              </div>
              <div className="timeline-middle">
                {/* the current stop grows without taking more room, so nothing shifts */}
                <button
                  className={`block size-3 cursor-pointer rounded-full transition-transform ${
                    current ? 'bg-primary ring-primary/30 relative z-10 scale-[1.8] ring-3' : `group-hover:scale-150 ${each < year ? 'bg-primary' : 'bg-base-300'}`
                  }`}
                  aria-label={formatYear(each)}
                  aria-current={current ? 'step' : undefined}
                  tabIndex={current ? 0 : -1}
                />
              </div>
              {i < years.length - 1 && line(each < year)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Width of one year on the wheel */
const NOTCH = 72;

/** Small marks between the years, and a longer one under each. */
const TICKS = {
  backgroundImage: 'linear-gradient(currentColor, currentColor), repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px 12px)',
  backgroundSize: '2px 100%, 100% 50%',
  backgroundPosition: 'center bottom, left bottom',
  backgroundRepeat: 'no-repeat',
};

/**
 * For a finger: the needle stays put in the middle and the years turn under it,
 * carrying on after a flick and coming to rest on a year.
 */
function Wheel({ year, choose, onHold }: TrackProps & { onHold: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  /** True once a finger has turned the wheel, false while it turns itself */
  const held = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = years.indexOf(year);
  const [under, setUnder] = useState(index);

  useEffect(() => () => clearTimeout(settle.current), []);

  // turn to the chosen year when something else changes it
  useEffect(() => {
    const element = frame.current!;
    if (nearest(element.scrollLeft, NOTCH, years.length) !== index) {
      held.current = false;
      clearTimeout(settle.current);
      element.scrollTo({ left: index * NOTCH, behavior: shown.current ? 'smooth' : 'auto' });
    }
    shown.current = true;
  }, [index]);

  const turned = () => {
    const now = nearest(frame.current!.scrollLeft, NOTCH, years.length);
    setUnder(now);
    if (!held.current) return;
    // the map is slow to draw on a phone, so it waits for the wheel to come to rest
    clearTimeout(settle.current);
    settle.current = setTimeout(() => choose(years[now]), 120);
  };

  const hold = () => {
    held.current = true;
    onHold();
  };

  const step = (event: KeyboardEvent) => {
    const next = arrowed(event, index);
    if (next !== undefined) choose(years[next]);
  };

  const space = <span className="shrink-0" style={{ width: `calc(50% - ${NOTCH / 2}px)` }} />;

  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={frame}
        role="slider"
        tabIndex={0}
        aria-label="Year"
        aria-valuemin={0}
        aria-valuemax={years.length - 1}
        aria-valuenow={under}
        aria-valuetext={formatYear(years[under])}
        className={`bg-base-200 rounded-box flex h-14 touch-pan-x snap-x snap-mandatory overflow-x-auto overscroll-x-contain select-none ${NO_SCROLLBAR}`}
        style={{ maskImage: 'linear-gradient(to right, transparent, black 25%, black 75%, transparent)' }}
        onScroll={turned}
        onPointerDown={hold}
        onTouchStart={hold}
        onWheel={hold}
        onKeyDown={step}
      >
        {space}
        {years.map((each, i) => (
          <div key={each} className="flex shrink-0 snap-center flex-col items-center justify-between" style={{ width: NOTCH }} onClick={() => choose(each)}>
            <span className={`pt-2.5 text-sm whitespace-nowrap tabular-nums transition-transform ${i === under ? 'scale-125 font-bold' : 'text-base-content/60'}`}>
              {short(each)}
            </span>
            <span aria-hidden className="text-base-content/30 h-4 w-full" style={TICKS} />
          </div>
        ))}
        {space}
      </div>
      {/* the needle */}
      <span aria-hidden className="border-t-primary pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 border-x-[6px] border-t-8 border-x-transparent" />
      <span aria-hidden className="bg-primary pointer-events-none absolute bottom-0 left-1/2 h-5 w-1 -translate-x-1/2 rounded-full" />
    </div>
  );
}
