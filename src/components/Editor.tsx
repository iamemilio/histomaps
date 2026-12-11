import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { formatYear, issueLink, type Empire, type Polygons } from '../lib/change';
import { borderChange, build, startingFields, type Fields, type Session, type Years } from '../lib/draft';
import { listSuggestions } from '../lib/github';
import { draftKey, saveDraft } from '../lib/storage';
import { isSame, isWaiting, likelyRepeats, readSuggestions, type Listed, type Sent } from '../lib/suggestions';
import Matches, { ConfirmSend, type Ranked } from './Matches';
import { isLive, issueLinkTo, openGitHub } from './Pending';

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
  /** The number of the suggestion being compared on the map */
  compared?: number;
  /** Whether its border is on the map */
  shown: boolean;
  onCompare: (other?: Ranked) => void;
  /** The names already on this map */
  onMap: string[];
  /** From the map: what happened to the last shape drawn or dragged */
  note?: string;
  onClose: () => void;
  /** Submit was pressed, and GitHub is opening */
  onSent: (record: Sent) => void;
}

export default function Editor({ session, card, shape, onMap, compared, shown, onCompare, note, onClose, onSent }: Props) {
  const [fields, setFields] = useState(() => session.draft?.fields ?? startingFields(session, card));
  const [link, setLink] = useState<Awaited<ReturnType<typeof issueLink>>>();
  /** What others have sent; absent until GitHub has answered */
  const [others, setOthers] = useState<Listed[]>();
  const [unchecked, setUnchecked] = useState(false);
  /** Submit was pressed too early, so say what is still needed */
  const [asked, setAsked] = useState(false);
  // worked out when the border moves, not at every key press
  const border = useMemo(() => borderChange(session, shape), [session, shape]);
  const { draft, change, missing } = build(session, card, fields, shape, border);
  const packed = change && JSON.stringify(change);
  const set = (next: Partial<Fields>) => setFields((now) => ({ ...now, ...next }));
  const setRow = (i: number, next: Partial<Years>) => set({ years: fields.years.map((row, j) => (j === i ? { ...row, ...next } : row)) });

  // the link is made ahead of the click, so the browser does not block the new tab
  useEffect(() => {
    let current = true;
    setLink(undefined);
    if (packed) void issueLink(JSON.parse(packed), session.from).then((made) => current && setLink(made));
    return () => {
      current = false;
    };
  }, [packed]);

  // what others have already sent; without it the bot still catches repeats
  useEffect(() => {
    listSuggestions()
      .then(readSuggestions)
      .then(setOthers, () => setUnchecked(true));
  }, []);

  const name = session.original ? session.original.properties.name : fields.name.trim();
  const checking = !others && !unchecked;
  const matches: Ranked[] = likelyRepeats(draft, others ?? [], isLive);
  const taken = !session.original && !!draft.name && onMap.some((other) => other.toLowerCase() === draft.name.toLowerCase());
  // one turned down can be sent again, say with a better source
  const repeat = change && others?.find((each) => isWaiting(each, isLive) && isSame(each.change, change));
  const [confirming, setConfirming] = useState(false);
  // editing can push the one being compared out of the top few
  const lost = compared !== undefined && !matches.some(({ number }) => number === compared);
  useEffect(() => {
    if (lost) onCompare(undefined);
  }, [lost]);

  const submit = () => {
    const record = change && link && { data: link.data, url: link.url, paste: link.paste, name: change.name, year: change.year, draft: draftKey(session) };
    if (!record) return;
    saveDraft(session, { fields, shape });
    // closed a moment later: the browser will not follow a link that is already gone
    const close = (copied?: boolean) => setTimeout(() => onSent({ ...record, copied }));
    if (record.paste) void navigator.clipboard.writeText(record.paste).then(() => close(true), () => close(false));
    else close();
  };

  const sendLink = (label: string) => (
    <a className="btn btn-primary btn-sm" href={link!.url} target="_blank" rel="noopener noreferrer" onClick={(event) => {
      // copying comes first: it is refused once the new window has the focus
      submit();
      openGitHub(event);
    }}>
      {label}
    </a>
  );
  const ready = !!link && !missing && !repeat && !checking;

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
        <Matches name={name} matches={matches} mine={draft} compared={compared} shown={shown} onCompare={onCompare} />
        {taken && (
          <p role="status" className="bg-warning text-warning-content rounded-box p-2 text-xs">
            {draft.name} is already on this map. If it is the same realm, cancel and edit that one.
          </p>
        )}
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
        {repeat ? (
          <a className="btn btn-sm" href={issueLinkTo(repeat.number)} target="_blank" rel="noopener noreferrer">
            Already sent: see #{repeat.number}
          </a>
        ) : checking && !missing ? (
          <button className="btn btn-sm" disabled>
            Checking for repeats…
          </button>
        ) : ready ? (
          matches.length || taken ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirming(true)}>
              Submit
            </button>
          ) : (
            sendLink('Submit')
          )
        ) : (
          <button className="btn btn-primary btn-sm" onClick={() => setAsked(true)}>
            Submit
          </button>
        )}
        {confirming && ready && (
          <ConfirmSend matches={matches} taken={taken ? draft.name : undefined} onCompare={onCompare} onClose={() => setConfirming(false)} send={sendLink('Yes, send mine')} />
        )}
        {asked && missing && (
          <p className="text-xs" role="alert">
            {missing}
          </p>
        )}
        {unchecked && !missing && (
          <p className="text-xs" role="status">
            Couldn't check what others have sent, so yours may repeat one.
          </p>
        )}
        {!missing && link?.paste && (
          <p className="text-xs" role="status">
            Too big to fill in for you: Submit copies it, and you paste it into "Change data" on GitHub.
          </p>
        )}
      </div>
    </aside>
  );
}
