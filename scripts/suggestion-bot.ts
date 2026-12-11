// Run by .github/workflows/suggestions.yml. A new suggestion gets a preview link;
// a comment saying "approve" from someone with write access publishes it.
//
// Everything in an issue is written by a stranger: it is only ever passed to
// programs as an argument, never through a shell.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { changeInIssue, decode, describe, PUBLISHED, STALE, WATER, type Change } from '../src/lib/change.ts';
import { applySuggestion } from './apply-suggestion.ts';

export interface Event {
  issue: { number: number; body: string | null; state: string; pull_request?: unknown };
  comment?: { body: string; user: { login: string } };
}

export interface Tools {
  /** `owner/name` */
  repo: string;
  /** Folder holding borders/ and empires/ */
  data: string;
  gh: (...args: string[]) => string;
  git: (...args: string[]) => string;
  /** The checks a pull request has to pass; throws if one fails */
  check: () => void;
}

const isSuggestion = ({ issue }: Event) => !issue.pull_request && !!issue.body?.includes('### Change data');

const say = (event: Event, tools: Tools, text: string) =>
  tools.gh('issue', 'comment', String(event.issue.number), '--repo', tools.repo, '--body', text);

/** Indented, so nothing in a suggestion is read as formatting or a mention. */
const quote = (text: string) => text.split('\n').map((line) => `    ${line}`).join('\n');

const UNREADABLE = 'The change data in this suggestion could not be read, so it cannot be published. Please send it again from the map.';

async function read(event: Event): Promise<Change | undefined> {
  try {
    return await decode(changeInIssue(event.issue.body ?? ''));
  } catch {
    return undefined;
  }
}

export async function greet(event: Event, tools: Tools) {
  if (!isSuggestion(event)) return;
  const change = await read(event);
  if (!change) return void say(event, tools, UNREADABLE);
  const [owner, name] = tools.repo.split('/');
  say(
    event,
    tools,
    [
      'Thank you! Your suggestion is waiting for someone who helps run the map. Their answer will show up here.',
      `**[Review this change](https://${owner.toLowerCase()}.github.io/${name}/?review=${event.issue.number})** to see it before and after.`,
      'Maintainers: comment `approve` to publish it, or press **Close issue** to turn it down.',
      'This is what would be published:',
      quote(describe(change)),
    ].join('\n\n'),
  );
}

function mayPublish(login: string, tools: Tools) {
  const permission = tools.gh('api', `repos/${tools.repo}/collaborators/${login}/permission`, '--jq', '.permission').trim();
  return permission === 'admin' || permission === 'write';
}

/** Anyone can rewrite their own issue after it was reviewed, so an edited one is refused. */
function wasEdited(number: number, tools: Tools) {
  const [owner, name] = tools.repo.split('/');
  const query = 'query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){lastEditedAt}}}';
  const answer = tools.gh('api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`, '--jq', '.data.repository.issue.lastEditedAt');
  return !['', 'null'].includes(answer.trim());
}

/** Records that this commit passed, under the name branch protection requires: the job in ci.yml. */
const markChecked = (sha: string, tools: Tools) =>
  tools.gh('api', `repos/${tools.repo}/check-runs`, '-f', 'name=check', '-f', `head_sha=${sha}`, '-f', 'status=completed', '-f', 'conclusion=success');

/** True if the data changed and the site needs publishing. */
export async function approve(event: Event, tools: Tools) {
  const { issue, comment } = event;
  if (!isSuggestion(event) || issue.state !== 'open' || !comment || !/^\s*approved?\s*[.!]?\s*$/i.test(comment.body)) return false;

  const refuse = (why: string) => {
    say(event, tools, why);
    return false;
  };
  if (!mayPublish(comment.user.login, tools)) return refuse('Only people who help run the map can publish suggestions.');
  if (wasEdited(issue.number, tools)) {
    return refuse('This suggestion was edited after it was sent, so it may not be what was reviewed. Please send it again from the map.');
  }
  const change = await read(event);
  if (!change) return refuse(UNREADABLE);

  const title = describe(change).split('\n')[0];
  // main only takes commits that passed the check, so the commit is put on a
  // branch of its own, marked as checked, and then moved onto main
  const branch = `suggestion/${issue.number}`;
  for (let attempt = 1; ; attempt++) {
    tools.git('fetch', 'origin', 'main');
    tools.git('reset', '--hard', 'origin/main');
    tools.git('clean', '-fd', '--', 'data');
    try {
      applySuggestion(tools.data, change);
      tools.check();
    } catch (error) {
      const why = (error as Error).message;
      console.error(why); // kept in the Actions log, not repeated on the issue
      return refuse(why === STALE || why === WATER ? why : 'This suggestion does not pass the data checks, so it was not published. A developer can see why in the Actions tab.');
    }
    tools.git('add', 'data');
    tools.git('commit', '-m', `Suggestion #${issue.number}: ${title}`, '-m', `Source: ${change.source}\nApproved by ${comment.user.login}`);
    try {
      tools.git('push', '--force', 'origin', `HEAD:refs/heads/${branch}`);
      markChecked(tools.git('rev-parse', 'HEAD').trim(), tools);
      tools.git('push', 'origin', 'HEAD:main');
      break;
    } catch (error) {
      // something else was published in between; start again on top of it
      if (attempt === 5) throw error;
    }
  }
  // the change is on main now, so nothing below may stop the site being updated
  for (const tidy of [
    () => tools.git('push', 'origin', '--delete', branch),
    // how the review screen knows there is nothing left to compare
    () => {
      tools.gh('label', 'create', PUBLISHED, '--repo', tools.repo, '--force', '--color', '0e8a16', '--description', 'On the map');
      tools.gh('issue', 'edit', String(issue.number), '--repo', tools.repo, '--add-label', PUBLISHED);
    },
    () => say(event, tools, 'Approved. The map will update in a few minutes.'),
    () => tools.gh('issue', 'close', String(issue.number), '--repo', tools.repo),
  ]) {
    try {
      tidy();
    } catch (error) {
      console.error((error as Error).message);
    }
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event: Event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, 'utf8'));
  const run = (program: string) => (...args: string[]) => execFileSync(program, args, { encoding: 'utf8' });
  const tools: Tools = {
    repo: process.env.GITHUB_REPOSITORY!,
    data: 'data',
    gh: run('gh'),
    git: run('git'),
    // the same three steps as ci.yml
    check: () => {
      for (const script of ['validate', 'test', 'build']) execFileSync('npm', ['run', script], { stdio: 'inherit' });
    },
  };
  if (process.env.GITHUB_EVENT_NAME === 'issues') await greet(event, tools);
  else if (await approve(event, tools)) appendFileSync(process.env.GITHUB_OUTPUT!, 'published=true\n');
}
