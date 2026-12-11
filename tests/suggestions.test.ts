import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyToCard, describe, issueLink } from '../src/lib/change.ts';
import { about, citation, isSame, overlaps, readSuggestions, settle, statusOf, type Issue, type Sent } from '../src/lib/suggestions.ts';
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

test('suggestions about one realm on one map overlap', () => {
  assert.ok(overlaps(about(edit), editOf(rome, { partOf: 'Someone' })));
  assert.ok(!overlaps(about(edit), editOf(han, { summary: 'Han.' })));
});

test('on another map they only overlap if both change the card all maps share', () => {
  const elsewhere = { ...edit, year: 200 };
  assert.ok(overlaps(about(edit), elsewhere));
  assert.ok(!overlaps(about(edit), { ...elsewhere, summary: undefined }));
  assert.ok(!overlaps({ ...about(edit), card: false }, elsewhere));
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
  const { url } = await issueLink(edit);
  assert.equal(new URL(url).searchParams.get('title'), 'Suggestion: Roman Empire');
});
