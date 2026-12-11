// What this browser has sent: finding it on GitHub, and showing where it stands.
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { decode, formatYear, REPO, type Change } from '../lib/change';
import { empires } from '../lib/data';
import { listSuggestions } from '../lib/github';
import { dropDraft, loadSent, saveSent } from '../lib/storage';
import { citation, settle, type Sent } from '../lib/suggestions';

/** Whether an approved suggestion is on this copy of the site yet. */
export const isLive = (change: Change) => !!empires.get(change.name)?.sources.includes(citation(change));

export const issueLinkTo = (issue: number) => `https://github.com/${REPO}/issues/${issue}`;

const stands = ({ issue, status }: Sent) =>
  !issue ? 'Not sent yet' : status === 'approved' ? 'Approved, goes live Sunday' : status === 'closed' ? 'Closed without approval' : 'Waiting for review';

/** True while a suggestion is still waiting on someone. */
export const isPending = ({ status }: Sent) => !status || status === 'open';

export function useSent() {
  const [sent, setSent] = useState(loadSent);

  useEffect(() => saveSent(sent), [sent]);
  // another tab of the map may send or discard one
  useEffect(() => {
    const reload = () => setSent(loadSent());
    addEventListener('storage', reload);
    return () => removeEventListener('storage', reload);
  }, []);

  const add = useCallback((record: Sent) => setSent((now) => [...now.filter((each) => each.data !== record.data), record]), []);
  const discard = useCallback((record: Sent) => {
    if (!record.issue) dropDraft(record.draft);
    setSent((now) => now.filter((each) => each.data !== record.data));
  }, []);

  /** Asks GitHub; true if something is still not found there. */
  const check = useCallback(async () => {
    const before = loadSent();
    const after = settle(before, await listSuggestions());
    // its draft is only needed until GitHub has it
    after.forEach((each, i) => each.issue && !before[i].issue && dropDraft(each.draft));
    // once it is on the map there is nothing left to follow
    const live = new Set<string>();
    for (const each of after.filter(({ status }) => status === 'approved')) {
      if (await decode(each.data).then(isLive, () => false)) live.add(each.data);
    }
    setSent((now) => now.map((each) => after.find(({ data }) => data === each.data) ?? each).filter(({ data }) => !live.has(data)));
    return after.some((each) => !each.issue);
  }, []);

  const following = sent.some(({ status }) => status !== 'closed');
  // look when the page is opened, and each time someone comes back to it
  useEffect(() => {
    if (!following) return;
    let last = 0;
    let again: ReturnType<typeof setTimeout>;
    const look = () => {
      // GitHub only answers so many questions an hour
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return;
      last = Date.now();
      check().then(
        (missing) => {
          clearTimeout(again);
          // a new issue can take a moment to be listed
          if (missing) again = setTimeout(() => void check().catch(() => {}), 20_000);
        },
        () => {},
      );
    };
    look();
    addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearTimeout(again);
      removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, [following, check]);

  return { sent, add, discard, check };
}

const copy = ({ paste }: Sent) => {
  if (paste) void navigator.clipboard.writeText(paste).catch(() => {});
};

/**
 * On a computer, GitHub opens in a small window, so the map stays in view behind it.
 * Phones, and a browser that refuses the window, follow the link as usual.
 */
export function openGitHub(event: MouseEvent<HTMLAnchorElement>) {
  if (matchMedia('(pointer: coarse)').matches || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const popup = window.open(event.currentTarget.href, '_blank', 'popup,width=900,height=800');
  if (!popup) return;
  popup.opener = null;
  event.preventDefault();
}

function Reopen({ record, children }: { record: Sent; children: string }) {
  return (
    <a className="link" href={record.url} target="_blank" rel="noopener noreferrer" onClick={(event) => {
      copy(record);
      openGitHub(event);
    }}>
      {children}
    </a>
  );
}

interface NoticeProps {
  record: Sent;
  onCheck: () => void;
  onDiscard: () => void;
  onHide: () => void;
}

/** Over the map, straight after Submit. */
export function SentNotice({ record, onCheck, onDiscard, onHide }: NoticeProps) {
  return (
    <div
      role="status"
      className="card bg-base-100 border-primary absolute inset-x-2 top-24 z-[1002] gap-1 border-2 p-3 text-sm shadow-xl sm:inset-x-auto sm:top-3 sm:left-1/2 sm:w-80 sm:-translate-x-1/2"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-bold">{record.issue ? 'Sent! Waiting for review.' : record.paste ? 'Almost done: paste, then press Create.' : 'Almost done: press Create on GitHub.'}</p>
        <button className="btn btn-circle btn-ghost btn-xs" aria-label="Hide" onClick={onHide}>✕</button>
      </div>
      {record.issue ? (
        <p>
          Your edit to {record.name} is{' '}
          <a className="link" href={issueLinkTo(record.issue)} target="_blank" rel="noopener noreferrer">
            #{record.issue} on GitHub
          </a>
          . It is also listed in the menu.
        </p>
      ) : (
        <>
          {record.paste &&
            (record.copied !== false ? (
              <p>Too big to fill in for you, so "Change data" is empty on GitHub. It is copied: paste it there.</p>
            ) : (
              <label className="flex flex-col gap-1">
                Too big to fill in for you, and copying didn't work. Copy this into "Change data" on GitHub.
                <textarea className="textarea textarea-sm w-full" rows={2} readOnly value={record.paste} onFocus={(event) => event.target.select()} />
              </label>
            ))}
          <p className="text-base-content/70">This updates once GitHub has it.</p>
          <div className="flex gap-4">
            <Reopen record={record}>Open GitHub again</Reopen>
            <button className="link" onClick={onCheck}>Check now</button>
            <button className="link" onClick={onDiscard}>Discard</button>
          </div>
        </>
      )}
    </div>
  );
}

/** In the side menu. */
export function PendingList({ sent, onDiscard }: { sent: Sent[]; onDiscard: (record: Sent) => void }) {
  if (!sent.length) return null;
  return (
    // takes the room that is left, and only its cards scroll
    <section className="flex min-h-0 flex-col gap-2">
      <h2 className="text-lg font-bold">Pending suggestions</h2>
      <ul className="-mr-2 flex min-h-0 flex-col gap-2 overflow-y-auto pr-2 [scrollbar-color:var(--color-base-300)_transparent] [scrollbar-width:thin]">
        {sent.map((record) => (
          <li key={record.data} className="bg-base-200 rounded-box flex items-center gap-1 px-3 py-1.5 text-[13px]">
            <div className="min-w-0 flex-1">
              <p className="flex justify-between gap-2">
                <span className="truncate font-semibold">
                  {record.name} · {formatYear(record.year)}
                </span>
                {record.issue ? (
                  <a className="link shrink-0" href={issueLinkTo(record.issue)} target="_blank" rel="noopener noreferrer">
                    #{record.issue}
                  </a>
                ) : (
                  <span className="shrink-0">
                    <Reopen record={record}>Send</Reopen>
                  </span>
                )}
              </p>
              <p className="text-base-content/70 truncate">{stands(record)}</p>
            </div>
            {/* kept even when empty, so the links line up from card to card */}
            <div className="w-6 shrink-0">
              {(!isPending(record) || !record.issue) && (
                <button className="btn btn-circle btn-ghost btn-xs" aria-label={`Remove ${record.name}`} onClick={() => onDiscard(record)}>✕</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the realm's card says about an edit of one's own. */
export const noteFor = (sent: Sent[], name: string, year: number) => {
  const record = sent.find((each) => each.name === name && each.year === year && each.status !== 'closed');
  // lowercase only the first letter, to keep the capital on Sunday
  return record && `Your edit: ${stands(record).replace(/^./, (first) => first.toLowerCase())}`;
};
