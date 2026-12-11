import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mySuggestionsLink, reportLink } from '../lib/report';
import type { Sent } from '../lib/suggestions';
import { loadAppearance, setAppearance, type Appearance } from '../lib/theme';
import { PendingList } from './Pending';

interface Props {
  open: boolean;
  onClose: () => void;
  showPeoples: boolean;
  onShowPeoples: (show: boolean) => void;
  showNames: boolean;
  onShowNames: (show: boolean) => void;
  showDetail: boolean;
  onShowDetail: (show: boolean) => void;
  /** Only some maps have extra detail */
  hasDetail: boolean;
  /** What is on screen, to start a report with */
  reportAbout: string;
  /** Suggestions sent from this browser */
  sent: Sent[];
  onDiscard: (record: Sent) => void;
}

function Toggle({ label, note, checked, onChange }: {
  label: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="text-base-content/80 block text-[13px]">{note}</span>
      </span>
      <input
        type="checkbox"
        className="toggle toggle-primary mt-1"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

const appearances: { value: Appearance; label: string; color: string; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'Light',
    color: 'text-amber-500',
    icon: (
      <>
        <circle cx="12" cy="12" r="5" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </>
    ),
  },
  { value: 'dark', label: 'Dark', color: 'text-indigo-400', icon: <path d="M21 13.2A9 9 0 1 1 10.8 3a7.2 7.2 0 0 0 10.2 10.2z" /> },
  {
    value: 'device',
    label: 'Auto',
    color: 'text-fuchsia-400',
    icon: <path d="M10 3l2.2 5.8L18 11l-5.8 2.2L10 19l-2.2-5.8L2 11l5.8-2.2zM18.5 14l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />,
  },
];

/** daisyUI's boxed tabs, rounded off into a pill. Auto follows the device. */
function ThemeChoice() {
  const [choice, setChoice] = useState(loadAppearance);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-lg font-bold">Appearance</legend>
      <div className="tabs tabs-box w-full flex-nowrap rounded-full">
        {appearances.map(({ value, label, color, icon }) => {
          const chosen = choice === value;
          return (
            <button
              key={value}
              type="button"
              className={`tab flex-1 gap-1.5 rounded-full! px-2 ${chosen ? 'tab-active' : ''}`}
              aria-pressed={chosen}
              onClick={() => {
                setAppearance(value);
                setChoice(value);
              }}
            >
              <svg className={`size-4 fill-current transition-transform duration-300 ${chosen ? `${color} scale-125 rotate-12` : ''}`} viewBox="0 0 24 24" aria-hidden>
                {icon}
              </svg>
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** daisyUI's drawer: map filters in a panel that slides in from the left. */
export default function FilterDrawer(props: Props) {
  const { open, onClose } = props;
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // the panel cannot take focus until it has finished sliding in
    const timer = setTimeout(() => closeButton.current?.focus(), 350);
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('keydown', escape);
    return () => {
      clearTimeout(timer);
      removeEventListener('keydown', escape);
    };
  }, [open, onClose]);

  return (
    <div className="drawer-side z-[2000]">
      {/* not dimmed, so the effect of a filter can be seen straight away */}
      <div className="drawer-overlay bg-transparent!" onClick={onClose} />
      <aside id="filters" aria-label="Menu" className="bg-base-100 flex min-h-full [@media(min-height:700px)]:h-dvh w-72 max-w-[85vw] border-base-300 flex-col gap-5 border-r p-4 will-change-auto!">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Filters</h2>
          <button ref={closeButton} className="btn btn-circle btn-ghost btn-sm" aria-label="Close filters" onClick={onClose}>✕</button>
        </div>
        <Toggle
          label="Peoples & cultures"
          note="Tribes, nomads, farmers and hunter-gatherers"
          checked={props.showPeoples}
          onChange={props.onShowPeoples}
        />
        <Toggle label="Names on the map" note="Hovering still shows them" checked={props.showNames} onChange={props.onShowNames} />
        {props.hasDetail && (
          <Toggle
            label="Holy Roman Empire states"
            note="Draw its member states instead of one shape"
            checked={props.showDetail}
            onChange={props.onShowDetail}
          />
        )}
        <ThemeChoice />
        <PendingList sent={props.sent} onDiscard={props.onDiscard} />
        <div className="border-base-300 mt-auto flex flex-col gap-2 border-t pt-4">
          <h2 className="text-lg font-bold">Something wrong?</h2>
          <p className="text-base-content/80 text-[13px]">
            <span className="pointer-coarse:hidden">Right-click</span>
            <span className="hidden pointer-coarse:inline">Press and hold</span> to suggest edits or report issues in the app, or report general
            issues here.
          </p>
          <a className="btn btn-sm" href={reportLink(props.reportAbout, 'Side menu')} target="_blank" rel="noopener noreferrer">
            Report an issue
          </a>
          <a className="btn btn-sm" href={mySuggestionsLink} target="_blank" rel="noopener noreferrer">
            My suggestions
          </a>
        </div>
      </aside>
    </div>
  );
}
