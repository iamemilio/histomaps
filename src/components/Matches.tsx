// What others have suggested that bears on this one: the list in the editor, each
// set beside one's own, and the question asked before sending a likely duplicate.
import { useEffect, useRef, type ReactNode } from 'react';
import { formatYear, type Change } from '../lib/change';
import { explain, filled, type Field, type Listed, type Match } from '../lib/suggestions';
import { issueLinkTo, openGitHub } from './Pending';
import { MINE, NOW, THEIRS } from './SideBySide';

export type Ranked = Listed & { found: Match };

const labels: Record<Exclude<Field, 'border'>, string> = { name: 'Name', 'ruled by': 'Ruled by', description: 'Description', years: 'Years' };

/** What a suggestion says for a field, or nothing if it leaves the field alone. */
function says(change: Change, field: Exclude<Field, 'border'>) {
  if (!filled(change).includes(field)) return undefined;
  if (field === 'name') return change.name || 'nothing yet';
  if (field === 'ruled by') return change.partOf || 'no one';
  if (field === 'description') return change.summary || 'removed';
  return change.valid?.map(([from, to]) => `${formatYear(from)} to ${formatYear(to)}`).join(', ') || 'removed';
}

const Swatch = ({ color }: { color: string }) => <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden />;

function Key({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <Swatch color={color} />
      {children}
    </span>
  );
}

function Comparison({ mine, other, shown }: { mine: Change; other: Ranked; shown: boolean }) {
  const theirs = other.change;
  const fields = [...new Set([...filled(theirs), ...filled(mine)])];
  const sameMap = !!theirs.shape && theirs.year === mine.year;
  const drawn = sameMap && shown;
  // it may have been opened from the question before sending, with the list out of sight
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.scrollIntoView({ block: 'nearest' }), []);
  return (
    <div ref={box} className="bg-base-100 text-base-content rounded-field flex flex-col gap-2 p-2">
      {drawn && (
        <div>
          <p className="font-semibold">Border, on the map</p>
          <p className="flex flex-wrap gap-x-3">
            <Key color={THEIRS}>Theirs</Key>
            <Key color={MINE}>Yours</Key>
            {theirs.target && <Key color={NOW}>Now</Key>}
          </p>
          <p className="opacity-70">Shaded land is in only one of the two.</p>
        </div>
      )}
      {sameMap && !shown && <p>Their border can't be drawn on this map: it may be out of date.</p>}
      {!sameMap && fields.includes('border') && <p>Theirs doesn't change the border on this map.</p>}
      {fields
        .filter((field) => field !== 'border')
        .map((field) => (
          <div key={field}>
            <p className="font-semibold">{labels[field]}</p>
            {([['Theirs', THEIRS, theirs], ['Yours', MINE, mine]] as const).map(([who, color, change]) => (
              <p key={who} className="flex items-baseline gap-1">
                <Swatch color={color} />
                <span>
                  <span className="font-semibold">{who}:</span> {says(change, field) ?? <span className="opacity-60">not changed</span>}
                </span>
              </p>
            ))}
          </div>
        ))}
      <p className="opacity-70">Their source: {theirs.source}</p>
    </div>
  );
}

function IssueLink({ number }: { number: number }) {
  return (
    <a className="link font-semibold" href={issueLinkTo(number)} target="_blank" rel="noopener noreferrer" onClick={openGitHub}>
      #{number}
    </a>
  );
}

interface Props {
  /** What the realm is called, to head the list with */
  name: string;
  matches: Ranked[];
  mine: Change;
  /** The number of the one being compared */
  compared?: number;
  /** Whether that one's border is on the map */
  shown: boolean;
  onCompare: (other?: Ranked) => void;
}

export default function Matches({ name, matches, mine, compared, shown, onCompare }: Props) {
  if (!matches.length) return null;
  // worth stopping for, as against merely worth knowing
  const urgent = matches.some(({ found }) => found.kind !== 'apart');
  return (
    <div role="status" className={`rounded-box flex flex-col gap-2 p-2 text-xs ${urgent ? 'bg-warning text-warning-content' : 'bg-base-200'}`}>
      <p className="font-semibold">Already suggested for {name || 'this area'}:</p>
      {matches.map((each) => {
        const open = compared === each.number;
        return (
          <div key={each.number} className="flex flex-col gap-1">
            <p>
              <IssueLink number={each.number} /> {explain(each.found, each.status === 'approved')}
            </p>
            <button type="button" className="btn btn-xs self-start" aria-expanded={open} onClick={() => onCompare(open ? undefined : each)}>
              {open ? 'Hide' : 'Compare'}
            </button>
            {open && <Comparison mine={mine} other={each} shown={shown} />}
          </div>
        );
      })}
    </div>
  );
}

interface ConfirmProps {
  likely: Ranked[];
  /** The name, if a realm called that is already on the map */
  taken?: string;
  onCompare: (other: Ranked) => void;
  onClose: () => void;
  /** The link that sends it */
  send: ReactNode;
}

/** Asked before sending something that looks like it has been sent already. */
export function ConfirmSend({ likely, taken, onCompare, onClose, send }: ConfirmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="modal modal-bottom sm:modal-middle" aria-label="Is yours different?" onClose={onClose}>
      <div className="modal-box flex flex-col gap-3 text-sm">
        <h3 className="text-lg font-bold">Is yours different?</h3>
        {likely.map((each) => (
          <div key={each.number} className="bg-base-200 rounded-box flex items-center gap-2 p-2">
            <p className="flex-1">
              <IssueLink number={each.number} /> {explain(each.found, each.status === 'approved')}
            </p>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => {
                onClose();
                onCompare(each);
              }}
            >
              Compare
            </button>
          </div>
        ))}
        {taken && <p>{taken} is already on this map.</p>}
        <div className="modal-action mt-0">
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Go back
          </button>
          {send}
        </div>
      </div>
    </dialog>
  );
}
