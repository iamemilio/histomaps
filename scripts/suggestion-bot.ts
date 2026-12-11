// Run by .github/workflows/suggestions.yml. A new suggestion gets a preview link;
// a comment saying "approve" from someone with write access saves it to main,
// where it waits for the weekly release.
//
// Everything in an issue is written by a stranger: it is only ever passed to
// programs as an argument, never through a shell.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { changeInIssue, decode, describe, formatYear, headline, APPROVED, STALE, WATER, type Change } from '../src/lib/change.ts';
import { explain, isSame, rank, readSuggestions, MOST_SHOWN, statusOf, type Listed } from '../src/lib/suggestions.ts';
import { applySuggestion } from './apply-suggestion.ts';

export interface Event {
  issue: { number: number; title?: string; body: string | null; state: string; pull_request?: unknown };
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

// the title alone is enough, so that one which skipped the form is still answered
const isSuggestion = ({ issue }: Event) => !issue.pull_request && (!!issue.title?.startsWith('Suggestion:') || !!issue.body?.includes('### Change data'));

const say = (event: Event, tools: Tools, text: string) =>
  tools.gh('issue', 'comment', String(event.issue.number), '--repo', tools.repo, '--body', text);

/** So nothing a contributor typed becomes formatting, HTML or a mention in what the bot says. */
const plain = (value: string) => value.replace(/[\\`*[\]<>|~]/g, '\\$&').replace(/@/g, '@\u200b');

const UNREADABLE = 'This suggestion is not in the right format, so it cannot be used. Please send it again from the map, in a web browser.';

async function read(event: Event): Promise<Change | undefined> {
  try {
    return await decode(changeInIssue(event.issue.body ?? ''));
  } catch {
    return undefined;
  }
}

/** The suggestions sent before this one that were not turned down. */
async function earlierThan(number: number, tools: Tools): Promise<Listed[]> {
  try {
    const found: { number: number; body: string; state: string; labels: { name: string }[] }[] = JSON.parse(
      tools.gh('issue', 'list', '--repo', tools.repo, '--label', 'suggestion', '--state', 'all', '--limit', '100', '--json', 'number,body,state,labels'),
    );
    const issues = found.map((each) => ({ number: each.number, body: each.body, status: statusOf(each.state, each.labels) }));
    return await readSuggestions(issues.filter((each) => each.number < number && each.status !== 'closed'));
  } catch (error) {
    // not knowing about repeats is no reason to leave a contributor unanswered
    console.error((error as Error).message);
    return [];
  }
}

/** Whether the map already has a realm called this. */
function isOnMap({ year, name }: Change, tools: Tools) {
  try {
    const map: { features: { properties: { name: string } }[] } = JSON.parse(readFileSync(join(tools.data, 'borders', `${year}.geojson`), 'utf8'));
    return map.features.some(({ properties }) => properties.name.toLowerCase() === name.toLowerCase());
  } catch {
    return false;
  }
}

export async function greet(event: Event, tools: Tools) {
  if (!isSuggestion(event)) return;
  const change = await read(event);
  if (!change) {
    say(event, tools, UNREADABLE);
    return void tools.gh('issue', 'close', String(event.issue.number), '--repo', tools.repo, '--reason', 'not planned');
  }

  const earlier = await earlierThan(event.issue.number, tools);
  const repeat = earlier.find((each) => isSame(each.change, change));
  if (repeat) {
    say(event, tools, `This is the same suggestion as #${repeat.number}, so this copy is closed. Follow that one for the answer. If it is not a repeat, someone who helps run the map can reopen this.`);
    return void tools.gh('issue', 'close', String(event.issue.number), '--repo', tools.repo, '--reason', 'not planned');
  }
  const ranked = rank(change, earlier.filter((each) => each.status === 'open'));
  const others = ranked.slice(0, MOST_SHOWN).map(({ number, found }) => `- #${number} ${explain(found)}`);
  if (ranked.length > MOST_SHOWN) others.push(`- and ${ranked.length - MOST_SHOWN} more under Issues`);
  const notes = [
    others.length && `Maintainers, also waiting:\n${others.join('\n')}`,
    !change.target && isOnMap(change, tools) && `Maintainers: there is already a realm of this name on the ${formatYear(change.year)} map.`,
  ];

  const [owner, name] = tools.repo.split('/');
  say(
    event,
    tools,
    [
      'Thank you! Your suggestion is waiting for someone who helps run the map. Their answer will show up here.',
      `**[Review this change](https://${owner.toLowerCase()}.github.io/${name}/?review=${event.issue.number})** to see it before and after.`,
      'Maintainers: comment `approve` to add it to the next weekly release, or press **Close issue** to turn it down.',
      ...notes,
      'This is what would change:',
      describe(change, plain),
    ]
      .filter(Boolean)
      .join('\n\n'),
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

/** True if the change was saved to main. */
export async function approve(event: Event, tools: Tools) {
  const { issue, comment } = event;
  if (!isSuggestion(event) || issue.state !== 'open' || !comment || !/^\s*approved?\s*[.!]?\s*$/i.test(comment.body)) return false;

  const refuse = (why: string) => {
    say(event, tools, why);
    return false;
  };
  if (!mayPublish(comment.user.login, tools)) return refuse('Only people who help run the map can approve suggestions.');
  if (wasEdited(issue.number, tools)) {
    return refuse('This suggestion was edited after it was sent, so it may not be what was reviewed. Please send it again from the map.');
  }
  const change = await read(event);
  if (!change) return refuse(UNREADABLE);

  const title = headline(change);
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
      // an approved change that beat this one may not be on the live map yet
      if (why === STALE) return refuse(`${why} If the map does not show the newer version yet, it will after Sunday's release.`);
      return refuse(why === WATER ? why : 'This suggestion does not pass the data checks, so it was not approved. A developer can see why in the Actions tab.');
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
  // the change is on main now, so a failure tidying up must not look like a failed approval
  for (const tidy of [
    () => tools.git('push', 'origin', '--delete', branch),
    // how the review screen, and the contributor, know it was accepted
    () => {
      tools.gh('label', 'create', APPROVED, '--repo', tools.repo, '--force', '--color', '0e8a16', '--description', 'In a weekly map release');
      tools.gh('issue', 'edit', String(issue.number), '--repo', tools.repo, '--add-label', APPROVED);
    },
    () => say(event, tools, 'Approved. It will be on the map after the next weekly release, which goes out on Sunday.'),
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
  else await approve(event, tools);
}
