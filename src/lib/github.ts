// Reading from GitHub for the review screen. The repo is public, so no sign-in is needed.
import { PUBLISHED, REPO } from './change.ts';
import type { DataFile } from './compare.ts';

const API: string = import.meta.env?.VITE_GITHUB_API ?? 'https://api.github.com';
const RAW: string = import.meta.env?.VITE_GITHUB_RAW ?? 'https://raw.githubusercontent.com';

/** Most files a pull request is previewed with, so a huge one does not stall the page */
const MOST = 30;

async function get(url: string, missing: string) {
  const response = await fetch(url);
  if (response.ok) return response;
  if (response.status === 404) throw new Error(missing);
  if (response.status === 403 || response.status === 429) throw new Error('GitHub is limiting requests from here. Try again later.');
  throw new Error('GitHub did not answer. Try again later.');
}

export type Status = 'open' | 'published' | 'closed';

export async function readIssue(number: number): Promise<{ body: string; status: Status }> {
  const issue = await (await get(`${API}/repos/${REPO}/issues/${number}`, 'There is no suggestion with that number.')).json();
  const published = issue.labels?.some(({ name }: { name: string }) => name === PUBLISHED);
  return { body: issue.body ?? '', status: published ? 'published' : issue.state === 'closed' ? 'closed' : 'open' };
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
