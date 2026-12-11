import { useEffect, useRef, useState } from 'react';
import { mySuggestionsLink, reportLink } from '../lib/report';
import { loadAppearance, setAppearance, type Appearance } from '../lib/theme';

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

const appearances: [Appearance, string][] = [
  ['device', 'Device'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ThemeChoice() {
  const [choice, setChoice] = useState(loadAppearance);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-semibold">Appearance</legend>
      <div className="join w-full">
        {appearances.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`btn btn-sm join-item flex-1 ${choice === value ? 'btn-primary' : ''}`}
            aria-pressed={choice === value}
            onClick={() => {
              setAppearance(value);
              setChoice(value);
            }}
          >
            {label}
          </button>
        ))}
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
      <aside id="filters" aria-label="Menu" className="bg-base-100 flex min-h-full w-72 max-w-[85vw] border-base-300 flex-col gap-5 border-r p-4 will-change-auto!">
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
        <div className="border-base-300 mt-auto flex flex-col gap-2 border-t pt-4">
          <a className="btn btn-sm mb-2" href={mySuggestionsLink} target="_blank" rel="noopener noreferrer">
            My suggestions
          </a>
          <h2 className="font-semibold">Something wrong?</h2>
          <p className="text-base-content/80 text-[13px]">
            <span className="pointer-coarse:hidden">Right-click</span>
            <span className="hidden pointer-coarse:inline">Press and hold</span> to suggest edits or report issues in the app, or report general
            issues here.
          </p>
          <a className="btn btn-sm" href={reportLink(props.reportAbout)} target="_blank" rel="noopener noreferrer">
            Report an issue
          </a>
        </div>
      </aside>
    </div>
  );
}
