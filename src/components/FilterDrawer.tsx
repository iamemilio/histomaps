import { useEffect, useRef } from 'react';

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
      <aside id="filters" aria-label="Filters" className="bg-base-100 flex min-h-full w-72 max-w-[85vw] border-base-300 flex-col gap-5 border-r p-4 will-change-auto!">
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
      </aside>
    </div>
  );
}
