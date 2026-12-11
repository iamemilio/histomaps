// The GitHub job, run against a real git repository with GitHub itself faked.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { encode, type Change } from '../src/lib/change.ts';
import { approve, greet, type Event, type Tools } from '../scripts/suggestion-bot.ts';
import { square, copyOfData, editOf, indexOfRealm, readMap, tempFolder } from './helpers.ts';

const rome = indexOfRealm('Roman Empire');

const gitIn = (cwd: string) => (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });

/** An "origin" holding the data, and the job's clone of it. */
function repository() {
  const root = tempFolder();
  const origin = join(root, 'origin.git');
  const seed = copyOfData();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  const wrap = join(root, 'seed');
  execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', origin, wrap], { stdio: 'pipe' });
  execFileSync(process.execPath, ['-e', 'require("fs").cpSync(process.argv[1], process.argv[2], {recursive: true})', seed, join(wrap, 'data')]);
  const git = gitIn(wrap);
  git('add', '.');
  git('commit', '-qm', 'start');
  git('push', '-q', 'origin', 'HEAD:main');
  // like branch protection: main only takes a commit that was marked as checked
  const passed = join(origin, 'passed');
  writeFileSync(passed, '');
  const hook = join(origin, 'hooks', 'pre-receive');
  writeFileSync(hook, '#!/bin/sh\nwhile read old new ref; do\n  if [ "$ref" = refs/heads/main ]; then grep -qx "$new" passed || exit 1; fi\ndone\n');
  chmodSync(hook, 0o755);
  const markPassed = (sha: string) => appendFileSync(passed, `${sha}\n`);
  const clone = (name: string) => {
    execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', origin, join(root, name)], { stdio: 'pipe' });
    return join(root, name);
  };
  return { origin, clone, markPassed };
}

function setup({ permission = 'write', edited = 'null', check = () => {}, marks = true, listed = [] as object[] } = {}) {
  const repo = repository();
  const job = repo.clone('job');
  const comments: string[] = [];
  const closed: string[] = [];
  const tools: Tools = {
    repo: 'someone/histomaps',
    data: join(job, 'data'),
    git: gitIn(job),
    check,
    gh: (...args) => {
      if (args[0] === 'issue' && args[1] === 'comment') comments.push(args.at(-1)!);
      else if (args[0] === 'issue' && args[1] === 'close') closed.push(args[2]);
      else if (args[0] === 'issue' && args[1] === 'list') return JSON.stringify(listed);
      else if (args[1] === 'graphql') return `${edited}\n`;
      else if (args[1].endsWith('/check-runs')) {
        if (marks) repo.markPassed(args.find((arg) => arg.startsWith('head_sha='))!.slice('head_sha='.length));
      }
      else return `${permission}\n`;
      return '';
    },
  };
  const log = () => gitIn(repo.origin)('log', '--format=%s');
  return { repo, job, tools, comments, closed, log };
}

async function issue(change: Change | string, comment = 'approve'): Promise<Event> {
  const data = typeof change === 'string' ? change : await encode(change);
  return {
    issue: { number: 7, state: 'open', body: `### What changed\n\nx\n\n### Change data\n\n\`\`\`text\n${data}\n\`\`\`` },
    comment: { body: comment, user: { login: 'friend' } },
  };
}

const change = () => editOf(rome, { summary: 'Rome. @someone ```' });

test('a new suggestion gets a preview link and what it would change', async () => {
  const { tools, comments } = setup();
  await greet(await issue(change()), tools);
  assert.match(comments[0], /https:\/\/someone\.github\.io\/histomaps\/\?review=7/);
  assert.match(comments[0], /\n\*\*Source:\*\* A book, page 1/);
});

test('an approved suggestion is committed, pushed and closed', async () => {
  const { tools, job, comments, closed, log } = setup();
  assert.equal(await approve(await issue(change()), tools), true);
  assert.match(log(), /^Suggestion #7: Edit Roman Empire on the 100 CE map/);
  assert.equal(readMap(join(job, 'data'), 100)[rome].properties.name, 'Roman Empire');
  assert.match(comments[0], /Approved/);
  assert.deepEqual(closed, ['7']);
});

test('main only takes the commit once it is marked as checked', async () => {
  const { tools, closed, log } = setup({ marks: false });
  await assert.rejects(async () => approve(await issue(change()), tools));
  assert.equal(log(), 'start\n');
  assert.deepEqual(closed, []);
});

test('the branch used for checking is removed afterwards', async () => {
  const { tools, repo } = setup();
  await approve(await issue(change()), tools);
  assert.equal(gitIn(repo.origin)('branch', '--list', 'suggestion/*'), '');
});

test('other comments are ignored', async () => {
  const { tools, comments, log } = setup();
  for (const comment of ['looks wrong', 'approve this? no', 'I would not approve']) {
    assert.equal(await approve(await issue(change(), comment), tools), false);
  }
  assert.deepEqual(comments, []);
  assert.equal(log(), 'start\n');
});

for (const [why, options, expected] of [
  ['someone without write access', { permission: 'read' }, /Only people who help run/],
  ['a suggestion edited after it was sent', { edited: '2026-01-01T00:00:00Z' }, /edited after it was sent/],
  ['data that fails the checks', { check: () => { throw new Error('bad'); } }, /does not pass the data checks/],
] as const) {
  test(`nothing is saved for ${why}`, async () => {
    const { tools, comments, closed, log } = setup(options);
    assert.equal(await approve(await issue(change()), tools), false);
    assert.match(comments[0], expected);
    assert.equal(log(), 'start\n');
    assert.deepEqual(closed, []);
  });
}

test('unreadable data is refused', async () => {
  const { tools, comments, log } = setup();
  assert.equal(await approve(await issue('"; rm -rf / #'), tools), false);
  assert.match(comments[0], /not in the right format/);
  assert.equal(log(), 'start\n');
});

for (const [why, body] of [
  ['skipped the form', 'This is a test issue'],
  ['was left empty', null],
  ['has data that cannot be read', '### Change data\n\n```text\nnonsense\n```'],
] as const) {
  test(`a suggestion that ${why} is closed, to be sent again`, async () => {
    const { tools, comments, closed } = setup();
    await greet({ issue: { number: 7, state: 'open', title: 'Suggestion: Byzantine Empire (1230 CE)', body } }, tools);
    assert.match(comments[0], /not in the right format.*send it again from the map/);
    assert.deepEqual(closed, ['7']);
  });
}

test('a push that loses a race is tried again on top of the other change', async () => {
  const state = setup();
  const other = state.repo.clone('other');
  let raced = false;
  state.tools.check = () => {
    if (raced) return;
    raced = true;
    const git = gitIn(other);
    writeFileSync(join(other, 'note.txt'), 'someone else');
    git('add', '.');
    git('commit', '-qm', 'someone else');
    state.repo.markPassed(git('rev-parse', 'HEAD').trim());
    git('push', '-q', 'origin', 'HEAD:main');
  };
  const published = await approve(await issue(change()), state.tools);
  assert.equal(published, true, state.comments.join());
  assert.deepEqual(state.log().trim().split('\n').slice(1), ['someone else', 'start']);
});

test('pull requests and ordinary issues are left alone', async () => {
  const { tools, comments } = setup();
  const event = await issue(change());
  await greet({ ...event, issue: { ...event.issue, pull_request: {} } }, tools);
  await greet({ ...event, issue: { ...event.issue, body: 'The map is broken' } }, tools);
  assert.deepEqual(comments, []);
});

test('an approved suggestion is labelled, so the review screen knows', async () => {
  const { tools } = setup();
  const calls: string[] = [];
  const { gh } = tools;
  tools.gh = (...args) => (calls.push(args.join(' ')), gh(...args));
  await approve(await issue(change()), tools);
  assert.ok(calls.some((call) => call.startsWith('issue edit 7 ') && call.endsWith('--add-label approved')));
});

for (const [what, program, matches] of [
  ['removing the branch', 'git', (args: string[]) => args.includes('--delete')],
  ['labelling the suggestion', 'gh', (args: string[]) => args[0] === 'label'],
  ['commenting', 'gh', (args: string[]) => args[1] === 'comment'],
  ['closing the issue', 'gh', (args: string[]) => args[1] === 'close'],
] as const) {
  test(`the approval still stands when ${what} fails after saving`, async () => {
    const { tools, log } = setup();
    const real = tools[program];
    tools[program] = (...args) => {
      if (matches(args)) throw new Error(`${what} failed`);
      return real(...args);
    };
    assert.equal(await approve(await issue(change()), tools), true);
    assert.match(log(), /^Suggestion #7/);
  });
}

/** An earlier suggestion, as `gh issue list` gives it. */
const earlier = async (number: number, of: Change, state = 'OPEN', labels: string[] = []) => ({
  number,
  state,
  labels: labels.map((name) => ({ name })),
  body: (await issue(of)).issue.body,
});

for (const [what, state, labels] of [
  ['one still waiting', 'OPEN', []],
  ['one already approved', 'CLOSED', ['approved']],
] as const) {
  test(`an exact repeat of ${what} is closed, pointing at the original`, async () => {
    const { tools, comments, closed } = setup({ listed: [await earlier(3, change(), state, [...labels])] });
    await greet(await issue(change()), tools);
    assert.match(comments[0], /same suggestion as #3/);
    assert.deepEqual(closed, ['7']);
  });
}

test('a different change to the same realm is kept, and the maintainer told of the other', async () => {
  const { tools, comments, closed } = setup({ listed: [await earlier(3, editOf(rome, { summary: 'Other words.' }))] });
  await greet(await issue(change()), tools);
  assert.match(comments[0], /also waiting:\n- #3 also changes the description\. Only one of the two can be approved\./);
  assert.deepEqual(closed, []);
});

test('a change that can be approved alongside is not listed to maintainers', async () => {
  const { tools, comments } = setup({ listed: [await earlier(3, editOf(rome, { partOf: 'Persia', was: { partOf: '' } }))] });
  await greet(await issue(editOf(rome, { summary: 'Rome.', was: { summary: '' } })), tools);
  assert.doesNotMatch(comments[0], /also waiting|#3/);
});

test('maintainers are told of three, and how many more there are', async () => {
  const listed = await Promise.all([1, 2, 3, 4, 5].map((n) => earlier(n, editOf(rome, { summary: `Words ${n}.` }))));
  const { tools, comments } = setup({ listed });
  await greet(await issue(change()), tools);
  assert.equal(comments[0].match(/^- #\d/gm)!.length, 3);
  assert.match(comments[0], /- and 2 more under Issues/);
});

test('turned down and later suggestions are not held against a new one', async () => {
  const { tools, comments, closed } = setup({ listed: [await earlier(3, change(), 'CLOSED'), await earlier(9, change())] });
  await greet(await issue(change()), tools);
  assert.doesNotMatch(comments[0], /#3|#9/);
  assert.match(comments[0], /Review this change/);
  assert.deepEqual(closed, []);
});

test('what a contributor typed cannot format or mention anything in the reply', async () => {
  const { tools, comments } = setup();
  await greet(await issue(editOf(rome, { summary: '@someone <img src=x> [click](http://x)\n# **big**', source: 'A book, page 1' })), tools);
  assert.ok(comments[0].includes('**Description:** @\u200bsomeone \\<img src=x\\> \\[click\\](http://x) # \\*\\*big\\*\\*'));
});

test('a new realm whose name is already on the map is pointed out', async () => {
  const { tools, comments } = setup();
  await greet(await issue({ v: 1, year: 100, name: 'Han', partOf: '', shape: { polygons: square(20, 20) }, source: 'A book', credit: '' }), tools);
  assert.match(comments[0], /already a realm of this name on the 100 CE map/);
});
