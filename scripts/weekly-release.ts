// Run by .github/workflows/weekly-release.yml. If the map data on main has changed
// since the latest release, cuts the next patch release from main.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export interface Tools {
  /** `owner/name` */
  repo: string;
  /** The commit to release */
  sha: string;
  gh: (...args: string[]) => string;
  git: (...args: string[]) => string;
}

export function nextPatch(tag: string) {
  const found = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  if (!found) throw new Error(`The latest release, ${tag}, is not named like v1.2.3, so the next one cannot be worked out.`);
  return `v${found[1]}.${found[2]}.${Number(found[3]) + 1}`;
}

/** The tag of the new release, or nothing if there was nothing new on the map. */
export function weeklyRelease({ repo, sha, gh, git }: Tools) {
  const last = gh('release', 'view', '--repo', repo, '--json', 'tagName', '--jq', '.tagName').trim();
  // code alone waits for someone to release it by hand
  if (!git('diff', '--name-only', last, sha, '--', 'data').trim()) return undefined;
  const tag = nextPatch(last);
  const changes = git('log', '--no-merges', '--format=- %s', `${last}..${sha}`, '--', 'data').trim();
  gh('release', 'create', tag, '--repo', repo, '--target', sha, '--title', tag, '--notes', `Map updates:\n\n${changes}`);
  return tag;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = (program: string) => (...args: string[]) => execFileSync(program, args, { encoding: 'utf8' });
  const tag = weeklyRelease({ repo: process.env.GITHUB_REPOSITORY!, sha: process.env.GITHUB_SHA!, gh: run('gh'), git: run('git') });
  if (tag) appendFileSync(process.env.GITHUB_OUTPUT!, `tag=${tag}\n`);
  console.log(tag ? `Released ${tag}` : 'No new map data, so nothing to release.');
}
