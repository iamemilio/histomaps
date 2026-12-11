// What has already been suggested, and whether a new one repeats it. The app and
// the GitHub job both use this file, so keep it free of anything browser-only.
import { APPROVED, applyToCard, changeInIssue, decode, type Change } from './change.ts';
import { sameGround } from './geometry.ts';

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

export type Field = 'border' | 'name' | 'ruled by' | 'description' | 'years';

/** The parts of a realm that every map shares, because they are on its card. */
const ON_CARD: Field[] = ['description', 'years'];

/** What a suggestion changes about the realm it edits. */
export function changed({ target, was, shape, name, summary, valid }: Change): Field[] {
  const fields: (Field | false)[] = [
    !!target && !!shape && 'border',
    !!target && name !== target.name && 'name',
    was?.partOf !== undefined && 'ruled by',
    summary !== undefined && 'description',
    !!valid && 'years',
  ];
  return fields.filter((field) => field !== false);
}

const value = (change: Change, field: Field) =>
  JSON.stringify({ border: change.shape, name: change.name, 'ruled by': change.partOf, description: change.summary, years: change.valid }[field]);

/** A name with capitals, accents, spaces and punctuation set aside. */
const plain = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** What a realm is called, before and after. Unnamed areas have no name to share. */
const names = ({ target, name }: Change) => [target?.name ?? '', name].map(plain).filter(Boolean);

export interface Match {
  /**
   * `same`: they make the same change. `clash`: only one of the two can be approved.
   * `copy`: it looks like the same new realm. `apart`: both can be approved.
   */
  kind: 'same' | 'clash' | 'copy' | 'apart';
  /** What the two both change */
  both: Field[];
  theirs: Field[];
  mine: Field[];
}

/** How another suggestion bears on this one, or nothing if it does not. */
export function match(mine: Change, other: Change): Match | undefined {
  const [ours, theirs] = [changed(mine), changed(other)];
  const sameYear = mine.year === other.year;
  const named = names(mine).some((name) => names(other).includes(name));
  const kindOf = (both: Field[], whole: boolean): Match['kind'] =>
    both.length && whole && both.every((field) => value(mine, field) === value(other, field)) ? 'same' : both.length ? 'clash' : 'apart';

  if (sameYear && mine.target && other.target && mine.target.index === other.target.index) {
    const both = ours.filter((field) => theirs.includes(field));
    // once a realm is renamed, an edit made under its old name no longer fits
    const renamed = theirs.includes('name') || ours.includes('name');
    const kind = kindOf(both, ours.length === theirs.length && both.length === ours.length);
    return { kind: renamed && kind === 'apart' ? 'clash' : kind, both, theirs, mine: ours };
  }

  // an edit that keeps its realm's name is not another copy of it, only a new or renamed realm is
  const fresh = ({ target, name }: Change) => !target || target.name !== name;
  if (sameYear && (!mine.target || !other.target) && fresh(mine) && fresh(other)) {
    const drawn = (change: Change) => (change.shape && 'polygons' in change.shape ? change.shape.polygons : undefined);
    const [a, b] = [drawn(mine), drawn(other)];
    if (named || (!mine.target && !other.target && a && b && sameGround(a, b))) return { kind: 'copy', both: [], theirs, mine: ours };
  }

  // another map, or another outline of the same name: only the card is shared
  const onCard = theirs.filter((field) => ON_CARD.includes(field));
  if (!named || !onCard.length) return undefined;
  const both = onCard.filter((field) => ours.includes(field));
  return { kind: kindOf(both, both.length === ours.length), both, theirs: onCard, mine: ours };
}

const words: Record<Field, string> = { border: 'the border', name: 'the name', 'ruled by': 'who ruled it', description: 'the description', years: 'the years' };
const list = (fields: Field[]) => fields.map((field) => words[field]).join(' and ');

/** What to say about a match. `approved` means the other one is waiting only to go live. */
export function explain({ kind, both, theirs, mine }: Match, approved = false) {
  const said =
    kind === 'same' ? 'makes the same change'
    : kind === 'copy' ? 'looks like the same realm'
    : kind === 'clash' ? (both.length ? `also changes ${list(both)}` : 'renames the realm')
    : theirs.length ? `changes ${list(theirs)}`
    : 'is about this realm too';
  if (approved) return `${said} and is approved. ${kind === 'clash' ? 'Send yours after Sunday, when it is on the map.' : 'It goes live Sunday.'}`;
  if (kind === 'clash') return `${said}. Only one of the two can be approved.`;
  return `${said}.${kind === 'apart' && theirs.length && mine.length ? ' Both can be approved.' : ''}`;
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
