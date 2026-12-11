// The weekly release, against a real git repository with GitHub itself faked.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { nextPatch, weeklyRelease } from '../scripts/weekly-release.ts';
import { tempFolder } from './helpers.ts';

/** A repository released as v0.2.1, then given the commits. */
function released(...commits: [path: string, message: string][]) {
  const folder = tempFolder();
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: folder, encoding: 'utf8', stdio: 'pipe' });
  mkdirSync(join(folder, 'data'));
  const commit = ([path, message]: [string, string]) => {
    writeFileSync(join(folder, path), message);
    git('add', '.');
    git('commit', '-qm', message);
  };
  git('init', '-q');
  commit(['data/map.json', 'start']);
  git('tag', 'v0.2.1');
  commits.forEach(commit);
  const created: string[][] = [];
  const gh = (...args: string[]) => (args[1] === 'view' ? 'v0.2.1\n' : (created.push(args), ''));
  return { release: () => weeklyRelease({ repo: 'someone/histomaps', sha: git('rev-parse', 'HEAD').trim(), gh, git }), created };
}

test('new map data is released as the next patch, listing what changed', () => {
  const { release, created } = released(['data/han.json', 'Suggestion #4: Edit Han'], ['code.ts', 'Tidy the code']);
  assert.equal(release(), 'v0.2.2');
  assert.equal(created[0][2], 'v0.2.2');
  assert.equal(created[0].at(-1), 'Map updates:\n\n- Suggestion #4: Edit Han');
});

test('nothing is released when only code has changed, or nothing at all', () => {
  for (const { release, created } of [released(), released(['code.ts', 'Tidy the code'])]) {
    assert.equal(release(), undefined);
    assert.deepEqual(created, []);
  }
});

test('the patch number counts up, and an unexpected tag is not guessed at', () => {
  assert.equal(nextPatch('v1.0.9'), 'v1.0.10');
  assert.throws(() => nextPatch('v2-beta'), /not named like/);
});
