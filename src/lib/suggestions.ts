// What has already been suggested, and whether a new one repeats it. The app and
// the GitHub job both use this file, so keep it free of anything browser-only.
import { APPROVED, applyToCard, changeInIssue, decode, type Change } from './change.ts';
import { groundShared, sameGround } from './geometry.ts';

export type Status = 'open' | 'approved' | 'closed';

export const statusOf = (state: string, labels: { name: string }[] = []): Status =>
  labels.some(({ name }) => name === APPROVED) ? 'approved' : state.toLowerCase() === 'closed' ? 'closed' : 'open';

/** A suggestion's issue, as GitHub lists it. */
export interface Issue {
  number: number;
  body: string;
  status: Status;
  /** Closed by someone who helps run the map, without approving it */
  rejected?: boolean;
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

/** The same text whatever order the keys are in: one read back from GitHub has its own. */
const inOrder = (change: Change) =>
  JSON.stringify(change, (_, value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort()) : value));

/** The very same suggestion, source and all. */
export const isSame = (a: Change, b: Change) => inOrder(a) === inOrder(b);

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
    return { kind: renamed && kind === 'apart' ? 'clash' : kind, both };
  }

  // an edit that keeps its realm's name is not another copy of it, only a new or renamed realm is
  const fresh = ({ target, name }: Change) => !target || target.name !== name;
  if (sameYear && (!mine.target || !other.target) && fresh(mine) && fresh(other)) {
    const drawn = (change: Change) => (change.shape && 'polygons' in change.shape ? change.shape.polygons : undefined);
    const [a, b] = [drawn(mine), drawn(other)];
    if (named || (!mine.target && !other.target && a && b && sameGround(a, b))) return { kind: 'copy', both: [] };
  }

  // another map, or another outline of the same name: only the card is shared
  const onCard = theirs.filter((field) => ON_CARD.includes(field));
  if (!named || !onCard.length) return undefined;
  const both = onCard.filter((field) => ours.includes(field));
  return { kind: kindOf(both, both.length === ours.length), both };
}

const words: Record<Field, string> = { border: 'the border', name: 'the name', 'ruled by': 'who ruled it', description: 'the description', years: 'the years' };
const list = (fields: Field[]) => fields.map((field) => words[field]).join(' and ');

/** Whether it looks like the same suggestion again: the same change, realm, or part of a realm. */
export const looksRepeated = ({ kind, both }: Match) => kind === 'same' || kind === 'copy' || both.length > 0;

/**
 * What to say about a match that cannot be approved alongside this one. `status`
 * is the other's: `approved` is waiting only to go live, `closed` was turned down.
 */
export function explain({ kind, both }: Match, status: Status = 'open') {
  const said =
    kind === 'same' ? 'makes the same change'
    : kind === 'copy' ? 'looks like the same realm'
    : both.length ? `also changes ${list(both)}`
    : 'renames the realm';
  if (status === 'closed') return `${said} and was turned down. Yours may not be accepted.`;
  if (status === 'approved') return `${said} and is approved. ${kind === 'clash' ? 'Send yours after Sunday, when it is on the map.' : 'It goes live Sunday.'}`;
  return kind === 'clash' ? `${said}. Only one of the two can be approved.` : `${said}.`;
}

/** How much two sets have in common, from 0 to 1. */
function overlap(a: string[], b: string[]) {
  const [left, right] = [new Set(a), new Set(b)];
  const both = [...left].filter((item) => right.has(item)).length;
  return both / (left.size + right.size - both || 1);
}

const wordsIn = (text = '') => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The points a border edit takes out, and the ones it puts in. */
const touched = (shape: Change['shape']) =>
  !shape || 'polygons' in shape
    ? []
    : [
        ...shape.splices.flatMap(([piece, ring, at, remove, add]) => [...Array.from({ length: remove }, (_, i) => `${piece}:${ring}:${at + i}`), ...add.map(String)]),
        ...(shape.add ?? []).flat(2).map(String),
      ];

const yearsIn = (valid: Change['valid'] = []) => valid.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i)));

/** The fields worth setting side by side: what was edited, or all a new realm says. */
export function filled(change: Change): Field[] {
  if (change.target) return changed(change);
  const { shape, partOf, summary, valid } = change;
  const fields: (Field | false)[] = ['name', !!shape && 'border', !!partOf && 'ruled by', summary !== undefined && 'description', !!valid && 'years'];
  return fields.filter((field) => field !== false);
}

function alike(mine: Change, other: Change, field: Field) {
  if (field === 'description') return overlap(wordsIn(mine.summary), wordsIn(other.summary));
  if (field === 'years') return overlap(yearsIn(mine.valid), yearsIn(other.valid));
  if (field === 'name') return Number(plain(mine.name) === plain(other.name));
  if (field === 'ruled by') return Number(plain(mine.partOf) === plain(other.partOf));
  const [a, b] = [mine.shape, other.shape];
  if (a && b && 'polygons' in a && 'polygons' in b) return groundShared(a.polygons, b.polygons);
  return overlap(touched(a), touched(b));
}

/** How alike two suggestions are, from 0 to 1: field by field, over all that either fills in. */
export function similarity(mine: Change, other: Change) {
  const [ours, theirs] = [filled(mine), filled(other)];
  // between new realms, where it is says more about whether it is the same one than what it is called
  const weight = (field: Field) => (field === 'border' && !mine.target && !other.target ? 2 : 1);
  let [total, most] = [0, 0];
  for (const field of new Set([...ours, ...theirs])) {
    most += weight(field);
    if (ours.includes(field) && theirs.includes(field)) total += weight(field) * alike(mine, other, field);
  }
  return total / (most || 1);
}

/** As many as anyone is shown at once. */
export const MOST_SHOWN = 3;

const WEIGHT: Record<Match['kind'], number> = { same: 3, copy: 2, clash: 1, apart: 0 };

/** The others that cannot be approved alongside this one, the most relevant first. */
export function rank<T extends { number: number; change: Change }>(mine: Change, others: T[]) {
  return others
    .flatMap((each) => {
      const found = match(mine, each.change);
      return found && found.kind !== 'apart' ? [{ ...each, found, likeness: similarity(mine, each.change) }] : [];
    })
    .sort((a, b) => WEIGHT[b.found.kind] - WEIGHT[a.found.kind] || b.likeness - a.likeness || a.number - b.number);
}

/**
 * Whether a suggestion is still waiting, for review or to go live. `live` says
 * whether an approved one is on the map already.
 */
export const isWaiting = ({ status, change }: Listed, live: (change: Change) => boolean) =>
  status === 'open' || (status === 'approved' && !live(change));

/**
 * The suggestions a new one may be repeating, to show before it is sent: those
 * still waiting, and those turned down.
 */
export function likelyRepeats(mine: Change, others: Listed[], live: (change: Change) => boolean) {
  const counted = others.filter((each) => isWaiting(each, live) || (each.status === 'closed' && each.rejected));
  return rank(mine, counted)
    .filter(({ found }) => looksRepeated(found))
    .slice(0, MOST_SHOWN);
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
  /** Whether `paste` reached the clipboard */
  copied?: boolean;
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
