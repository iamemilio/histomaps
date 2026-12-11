import { useEffect, useState } from 'react';
import { applyToCard, applyToMap, changeInIssue, decode, formatYear, REPO, type Change } from '../lib/change';
import { empires, years, type Snapshot } from '../lib/data';

const api: string = import.meta.env.VITE_GITHUB_API ?? 'https://api.github.com';

/** The issue number in a `?review=12` link, if this is one. */
export const reviewNumber = () => Number(new URLSearchParams(location.search).get('review')) || undefined;

export const issuePage = (number: number) => `https://github.com/${REPO}/issues/${number}`;

/** Reads a suggestion from its issue. The repo is public, so no sign-in is needed. */
export function useSuggestion(number?: number) {
  const [change, setChange] = useState<Change>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!number) return;
    let current = true;
    fetch(`${api}/repos/${REPO}/issues/${number}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 ? 'There is no suggestion with that number.' : 'GitHub did not answer. Try again later.');
        const read = await decode(changeInIssue((await response.json()).body ?? ''));
        if (!years.includes(read.year)) throw new Error('This suggestion is for a map that does not exist.');
        if (current) setChange(read);
      })
      .catch((error: Error) => {
        if (!current) return;
        // fetch fails with a TypeError when there is no connection
        if (error instanceof TypeError) setProblem('Could not reach GitHub. Check your connection and try again.');
        else setProblem(error.name === 'ZodError' || error instanceof SyntaxError ? 'The suggestion could not be read.' : error.message);
      });
    return () => {
      current = false;
    };
  }, [number]);

  return { change, problem };
}

/** The snapshot with the suggestion applied, and the shape before and after. */
export function preview(snapshot: Snapshot | undefined, change: Change | undefined) {
  if (!snapshot || !change || snapshot.year !== change.year) return {};
  try {
    const { feature, index } = applyToMap(snapshot.borders.features, change);
    const features = [...snapshot.borders.features];
    const before = index === undefined ? undefined : features[index];
    features.splice(index ?? features.length, index === undefined ? 0 : 1, feature);
    return { before, after: feature, snapshot: { ...snapshot, borders: { ...snapshot.borders, features } } };
  } catch (error) {
    return { problem: (error as Error).message };
  }
}

interface Props {
  number: number;
  change?: Change;
  problem?: string;
  showAfter: boolean;
  onShowAfter: (after: boolean) => void;
}

export default function ReviewPanel({ number, change, problem, showAfter, onShowAfter }: Props) {
  const oldName = change?.target?.name ?? '';
  const old = empires.get(oldName);
  const card = change && (showAfter ? applyToCard(empires.get(change.name), change) : old);

  return (
    <aside aria-label="Review a suggestion" className="card bg-base-100 absolute inset-x-2 bottom-2 z-[1002] max-h-[55%] shadow-xl sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-auto sm:max-h-[calc(100%-1.5rem)] sm:w-80">
      <div className="flex min-h-0 flex-col gap-2 overflow-auto p-3 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Suggestion #{number}</h2>
          <a className="link text-xs" href={location.pathname}>
            Close
          </a>
        </div>
        {problem && <p role="alert" className="alert alert-warning py-2">{problem}</p>}
        {!change && !problem && <span className="loading loading-dots" />}
        {change && (
          <>
            <div role="tablist" className="tabs tabs-box tabs-sm">
              {[false, true].map((after) => (
                <button key={String(after)} role="tab" aria-selected={showAfter === after} className={`tab flex-1 ${showAfter === after ? 'tab-active' : ''}`} onClick={() => onShowAfter(after)}>
                  {after ? 'After' : 'Before'}
                </button>
              ))}
            </div>
            <p className="text-lg font-bold">{showAfter ? change.name : oldName || 'Not on the map'}</p>
            <p className="text-base-content/70">
              {formatYear(change.year)} map · {change.target ? (change.shape ? 'border changed' : 'border unchanged') : 'new realm'}
            </p>
            {(showAfter ? change.partOf : '') && <p>Ruled by {change.partOf}</p>}
            {card?.valid && <p>Existed {card.valid.map(([from, to]) => `${formatYear(from)} to ${formatYear(to)}`).join(', ')}</p>}
            {card?.summary && <p className="whitespace-pre-line">{card.summary}</p>}
            <div className="bg-base-200 rounded-box p-2 text-xs break-words">
              <p>
                <b>Source given:</b> {change.source}
              </p>
              {change.credit && <p>From {change.credit}</p>}
            </div>
            <a className="btn btn-primary btn-sm" href={issuePage(number)}>
              Back to GitHub
            </a>
            <p className="text-base-content/70 text-xs">
              To publish it, comment <b>approve</b> there. To turn it down, press Close issue.
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
