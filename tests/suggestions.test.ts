import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyToCard, describe, issueLink } from '../src/lib/change.ts';
import { listSuggestions } from '../src/lib/github.ts';
import { citation, isSame, readSuggestions, settle, statusOf, type Issue, type Sent } from '../src/lib/suggestions.ts';
import { editOf, indexOfRealm } from './helpers.ts';

const rome = indexOfRealm('Roman Empire');
const han = indexOfRealm('Han');
const edit = editOf(rome, { summary: 'Rome.' });
const bodyOf = (data: string) => `### What changed\n\nx\n\n### Change data\n\n\`\`\`text\n${data}\n\`\`\``;
const issue = (number: number, data: string, status: Issue['status'] = 'open'): Issue => ({ number, body: bodyOf(data), status });
const sent: Sent = { data: 'abc', url: 'https://example.com', name: 'Han', year: 100, draft: 'd' };

test('an issue is approved by its label, whatever its state', () => {
  assert.equal(statusOf('OPEN'), 'open');
  assert.equal(statusOf('CLOSED'), 'closed');
  assert.equal(statusOf('closed', [{ name: 'approved' }]), 'approved');
});

test('issues that cannot be read are left out', async () => {
  const listed = await readSuggestions([issue(1, JSON.stringify(edit)), issue(2, 'nonsense'), { number: 3, body: 'a report', status: 'open' }]);
  assert.deepEqual(listed.map((each) => each.number), [1]);
});

test('only the very same suggestion counts as a repeat', () => {
  assert.ok(isSame(edit, { ...edit }));
  assert.ok(!isSame(edit, { ...edit, source: 'Another book' }));
  assert.ok(!isSame(edit, { ...edit, summary: 'Rome!' }));
});

test('the citation is the line publishing adds to the card', () => {
  assert.deepEqual(applyToCard(undefined, edit).sources, [citation(edit)]);
});

test('what was sent is found on GitHub by its data, taking the oldest copy', () => {
  assert.deepEqual(settle([sent], [issue(9, 'abc'), issue(7, 'abc'), issue(8, 'other')]), [{ ...sent, issue: 7, status: 'open' }]);
  assert.deepEqual(settle([sent], [issue(8, 'other')]), [sent]);
  assert.deepEqual(settle([sent], [issue(6, 'abc', 'closed')]), [sent]);
});

test('once found it is followed by its number, even if the issue was edited', () => {
  const known: Sent = { ...sent, issue: 7, status: 'open' };
  assert.deepEqual(settle([known], [issue(7, 'changed', 'approved')]), [{ ...known, status: 'approved' }]);
  assert.deepEqual(settle([known], []), [known]);
});

test('the issue reads as bold keys with plain values', () => {
  assert.equal(
    describe(editOf(han, { summary: 'Two\nlines.', credit: 'Sam' })),
    ['**Edit:** Han', '**Map:** 100 CE', '**Description:** Two lines.', `**Source:** ${edit.source}`, '**From:** Sam'].join('\n'),
  );
});

test('the title names the realm, not the year of the map', async () => {
  const { url } = await issueLink(edit, 'Map menu');
  assert.equal(new URL(url!).searchParams.get('title'), 'Suggestion: Roman Empire');
});

test('a closed suggestion counts as turned down only if someone running the map closed it', async (t) => {
  const answer = (number: number, closer: string, extra: object = {}) => ({
    number, state: 'closed', body: '', labels: [], user: { login: 'visitor' }, closed_by: { login: closer }, author_association: 'NONE', ...extra,
  });
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json([
      answer(1, 'maintainer'),
      answer(2, 'visitor'),
      answer(3, 'github-actions[bot]', { state_reason: 'not_planned' }),
      answer(4, 'maintainer', { state_reason: 'duplicate' }),
      answer(5, 'owner', { user: { login: 'owner' }, author_association: 'OWNER' }),
      answer(6, 'maintainer', { labels: [{ name: 'approved' }] }),
      { ...answer(7, 'maintainer'), state: 'open', closed_by: null },
      { ...answer(8, 'maintainer'), pull_request: {} },
    ]),
  );
  assert.deepEqual(
    (await listSuggestions()).map(({ number, status, rejected }) => [number, status, rejected]),
    [[1, 'closed', true], [2, 'closed', false], [3, 'closed', false], [4, 'closed', false], [5, 'closed', true], [6, 'approved', undefined], [7, 'open', undefined]],
  );
});
