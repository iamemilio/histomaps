// What has already been suggested, and whether a new one repeats it. The app and
// the GitHub job both use this file, so keep it free of anything browser-only.
import { APPROVED, applyToCard, changeInIssue, decode, type Change } from './change.ts';

export type Status = 'open' | 'approved' | 'closed';

export const statusOf = (state: string, labels: { name: string }[] = []): Status =>
  labels.some(({ name }) => name === APPROVED) ? 'approved' : state.toLowerCase() === 'closed' ? 'closed' : 'open';

/** A suggestion's issue, as GitHub lists it. */
export interface Issue {
  number: number;
  body: string;
  status: Status;
}

export interface Listed extends Issue {
  change: Change;
}

/** The packed change in an issue, exactly as it was sent. */
const sentData = (body: string) => {
  try {
    return changeInIssue(body).trim();
  } catch {
    return undefined;
  }
};

/** The issues whose change can be read. */
export async function readSuggestions(issues: Issue[]): Promise<Listed[]> {
  const read = await Promise.all(
    issues.map(async (issue) => {
      try {
        return { ...issue, change: await decode(changeInIssue(issue.body)) };
      } catch {
        return undefined;
      }
    }),
  );
  return read.filter((each) => each !== undefined);
}

/** The very same suggestion, source and all. */
export const isSame = (a: Change, b: Change) => JSON.stringify(a) === JSON.stringify(b);

/** The realm something is about. */
export interface About {
  year: number;
  name: string;
  /** Place of the shape in the map file; absent for a new realm */
  index?: number;
  /** Whether the card's words or years are changing, which every year shares */
  card: boolean;
}

const editsCard = ({ summary, valid }: Change) => summary !== undefined || valid !== undefined;

export const about = (change: Change): About => ({
  year: change.year,
  name: change.target?.name ?? change.name,
  index: change.target?.index,
  card: editsCard(change),
});

/** Whether another suggestion could get in the way of work on this realm. */
export function overlaps(realm: About, other: Change) {
  const theirs = about(other);
  if (realm.name.toLowerCase() !== theirs.name.toLowerCase()) return false;
  if (realm.year !== theirs.year) return !!realm.name && realm.card && theirs.card;
  return realm.index === undefined || theirs.index === undefined || realm.index === theirs.index;
}

/** The line a published suggestion leaves among its realm's sources. */
export const citation = (change: Change) => applyToCard(undefined, change).sources[0];

/** A suggestion sent from this browser. */
export interface Sent {
  /** The packed change, which is how its issue is recognised */
  data: string;
  /** GitHub's filled-in page, to open again */
  url: string;
  /** Too long for the link, so it has to be pasted */
  paste?: string;
  name: string;
  year: number;
  /** Where its draft is kept until GitHub has it */
  draft: string;
  /** Absent until it has been found on GitHub */
  issue?: number;
  status?: Status;
}

/** Brings what this browser sent up to date with what GitHub has. */
export function settle(sent: Sent[], issues: Issue[]): Sent[] {
  // the oldest first, as the bot closes later repeats
  const oldest = [...issues].sort((a, b) => a.number - b.number);
  return sent.map((each) => {
    // one turned down earlier is not what has just been sent
    const found = oldest.find((issue) => (each.issue ? issue.number === each.issue : issue.status !== 'closed' && sentData(issue.body) === each.data));
    return found ? { ...each, issue: found.number, status: found.status } : each;
  });
}
