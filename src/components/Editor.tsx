import { useEffect, useState, type ReactNode } from 'react';
import { formatYear, issueLink, type Empire, type Polygons } from '../lib/change';
import { build, startingFields, type Fields, type Session, type Years } from '../lib/draft';
import { saveDraft } from '../lib/storage';

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      {children}
      {hint && <span className="text-base-content/70 text-xs">{hint}</span>}
    </label>
  );
}

interface Props {
  session: Session;
  card?: Empire;
  shape?: Polygons;
  /** From the map: what happened to the last shape drawn or dragged */
  note?: string;
  onClose: () => void;
}

export default function Editor({ session, card, shape, note, onClose }: Props) {
  const [fields, setFields] = useState(() => session.draft?.fields ?? startingFields(session, card));
  const [link, setLink] = useState<{ url: string; paste?: string }>();
  const [copied, setCopied] = useState(false);
  /** Submit was pressed too early, so say what is still needed */
  const [asked, setAsked] = useState(false);
  const { change, missing } = build(session, card, fields, shape);
  const packed = change && JSON.stringify(change);
  const set = (next: Partial<Fields>) => setFields((now) => ({ ...now, ...next }));
  const setRow = (i: number, next: Partial<Years>) => set({ years: fields.years.map((row, j) => (j === i ? { ...row, ...next } : row)) });

  // the link is made ahead of the click, so the browser does not block the new tab
  useEffect(() => {
    let current = true;
    setLink(undefined);
    setCopied(false);
    if (packed) void issueLink(JSON.parse(packed)).then((made) => current && setLink(made));
    return () => {
      current = false;
    };
  }, [packed]);

  const submit = () => {
    saveDraft(session, { fields, shape });
    if (link?.paste) void navigator.clipboard.writeText(link.paste).then(() => setCopied(true));
  };

  return (
    <aside aria-label="Suggest a change" className="card bg-base-100 absolute inset-x-2 bottom-2 z-[1002] max-h-[55%] shadow-xl sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-3 sm:max-h-none sm:w-80">
      <div className="flex items-center justify-between gap-2 p-3 pb-0">
        <h2 className="font-bold">
          {session.original ? 'Suggest an edit' : 'Add a missing realm'} · {formatYear(session.year)}
        </h2>
        <button className="btn btn-ghost btn-xs" onClick={() => { saveDraft(session, undefined); onClose(); }}>
          Cancel
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3 text-sm">
        <p className="bg-base-200 rounded-box p-2 text-xs">
          {session.original
            ? 'Grab the orange border anywhere and drag it. Points stay on land, and open water is trimmed off. Right-click a point (or press and hold) to remove it. Zoom in for fine detail.'
            : 'Click around the realm, then click your first point to finish. Points may be at sea: only the land inside is kept, trimmed to the coast. Right-click undoes the last point.'}
        </p>

        <Field label="Name">
          <input className="input input-sm w-full" maxLength={120} value={fields.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Ruled by" hint="Leave empty if it ruled itself">
          <input className="input input-sm w-full" maxLength={120} value={fields.partOf} onChange={(e) => set({ partOf: e.target.value })} />
        </Field>
        <Field label="Description" hint="In your own words. Applies to this realm in every year.">
          <textarea className="textarea textarea-sm w-full" rows={3} maxLength={600} value={fields.summary} onChange={(e) => set({ summary: e.target.value })} />
        </Field>

        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Years it existed</legend>
          {fields.years.map((row, i) => (
            <div key={i} className="flex items-center gap-1">
              {(['from', 'to'] as const).map((end) => (
                <div key={end} className="join">
                  <input
                    className="input input-xs join-item w-14"
                    inputMode="numeric"
                    aria-label={`${end} year`}
                    placeholder={end}
                    value={row[end]}
                    onChange={(e) => setRow(i, { [end]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-xs join-item w-11"
                    onClick={() => setRow(i, { [`${end}Bce`]: !row[`${end}Bce`] })}
                  >
                    {row[`${end}Bce`] ? 'BCE' : 'CE'}
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-xs btn-circle" aria-label="Remove years" onClick={() => set({ years: fields.years.filter((_, j) => j !== i) })}>
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-xs self-start" onClick={() => set({ years: [...fields.years, { from: '', fromBce: false, to: '', toBce: false }] })}>
            Add years
          </button>
        </fieldset>

        <Field label="Where does this come from?" hint="A book and page, or a link. Required.">
          <input className="input input-sm w-full" maxLength={300} value={fields.source} onChange={(e) => set({ source: e.target.value })} />
        </Field>
        <Field label="Your name (optional)" hint="Shown with your source">
          <input className="input input-sm w-full" maxLength={80} value={fields.credit} onChange={(e) => set({ credit: e.target.value })} />
        </Field>
      </div>

      <div className="border-base-300 flex flex-col gap-1 border-t p-3">
        {note && (
          <p className="bg-warning text-warning-content rounded-field p-2 text-xs" role="alert">
            {note}
          </p>
        )}
        {link && !missing ? (
          <a className="btn btn-primary btn-sm" href={link.url} target="_blank" rel="noopener noreferrer" onClick={submit}>
            Submit
          </a>
        ) : (
          <button className="btn btn-primary btn-sm" onClick={() => setAsked(true)}>
            Submit
          </button>
        )}
        {asked && missing && (
          <p className="text-xs" role="alert">
            {missing}
          </p>
        )}
        {!missing && link?.paste && (
          <p className="text-xs" role="status">
            {copied
              ? 'Copied. In the GitHub page, paste into "Change data", then press Create.'
              : 'This is a large change: Submit copies it, and you paste it into "Change data" on GitHub.'}
          </p>
        )}
      </div>
    </aside>
  );
}
