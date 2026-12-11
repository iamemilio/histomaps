// Reading from GitHub for the review screen. The repo is public, so no sign-in is needed.
import { REPO } from './change.ts';
import type { DataFile } from './compare.ts';
import { statusOf, type Issue } from './suggestions.ts';

const API: string = import.meta.env?.VITE_GITHUB_API ?? 'https://api.github.com';
const RAW: string = import.meta.env?.VITE_GITHUB_RAW ?? 'https://raw.githubusercontent.com';

/** Most files a pull request is previewed with, so a huge one does not stall the page */
const MOST = 30;

async function get(url: string, missing: string, options?: RequestInit) {
  const response = await fetch(url, options);
  if (response.ok) return response;
  if (response.status === 404) throw new Error(missing);
  if (response.status === 403 || response.status === 429) throw new Error('GitHub is limiting requests from here. Try again later.');
  throw new Error('GitHub did not answer. Try again later.');
}

interface Answer {
  number: number;
  body: string | null;
  state: string;
  labels?: { name: string }[];
  pull_request?: unknown;
  state_reason?: string | null;
  user?: { login: string } | null;
  closed_by?: { login: string } | null;
  author_association?: string;
}

/**
 * Whether a closed suggestion was turned down. Not so for a repeat the bot closed,
 * or one its sender took back.
 */
function turnedDown({ closed_by, user, author_association, state_reason }: Answer) {
  if (closed_by?.login === 'github-actions[bot]' || state_reason === 'duplicate') return false;
  // only someone who helps run the map can close another person's issue
  return closed_by?.login !== user?.login || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(author_association ?? '');
}

function asIssue(answer: Answer): Issue {
  const status = statusOf(answer.state, answer.labels);
  return { number: answer.number, body: answer.body ?? '', status, ...(status === 'closed' && { rejected: turnedDown(answer) }) };
}

export async function readIssue(number: number): Promise<Issue> {
  return asIssue(await (await get(`${API}/repos/${REPO}/issues/${number}`, 'There is no suggestion with that number.')).json());
}

/** The latest suggestions, whoever made them. */
export async function listSuggestions(): Promise<Issue[]> {
  // asked again each time, or one just sent would be missing from a remembered answer
  const found: Answer[] = await (await get(`${API}/repos/${REPO}/issues?labels=suggestion&state=all&per_page=100`, 'The suggestions could not be listed.', { cache: 'no-cache', signal: AbortSignal.timeout(10_000) })).json();
  return found.filter((each) => !each.pull_request).map(asIssue);
}

interface Pull {
  base: { sha: string };
  head: { sha: string; repo: { full_name: string } | null };
}

interface Comparison {
  merge_base_commit: { sha: string };
  files: { filename: string; previous_filename?: string; status: string }[];
}

/** The data files a pull request changes, before and after, and the names of its other files. */
export async function readPull(number: number): Promise<{ files: DataFile[]; others: string[] }> {
  const gone = 'There is no pull request with that number.';
  const pull: Pull = await (await get(`${API}/repos/${REPO}/pulls/${number}`, gone)).json();
  // compared with where the branch started, so later changes on main are not shown as its own
  const compared: Comparison = await (await get(`${API}/repos/${REPO}/compare/${pull.base.sha}...${pull.head.sha}`, gone)).json();
  const data = compared.files.filter((file) => file.filename.startsWith('data/'));
  if (data.length > MOST) throw new Error('This pull request changes too many data files to preview. Look at it on GitHub.');

  const read = async (repo: string, sha: string, path: string) =>
    (await get(`${RAW}/${repo}/${sha}/${path}`, 'A file in this pull request could not be read.')).text();
  const files = await Promise.all(
    data.map(async (file) => ({
      path: file.filename,
      before: file.status === 'added' ? undefined : await read(REPO, compared.merge_base_commit.sha, file.previous_filename ?? file.filename),
      after: file.status === 'removed' ? undefined : await read(pull.head.repo?.full_name ?? REPO, pull.head.sha, file.filename),
    })),
  );
  return { files, others: compared.files.map((file) => file.filename).filter((name) => !name.startsWith('data/')) };
}
