import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readIssue } from '../src/lib/github.ts';

test('a suggestion is read with what became of it', async () => {
  const real = globalThis.fetch;
  const read = async (issue: object) => {
    globalThis.fetch = async () => new Response(JSON.stringify(issue));
    return readIssue(1);
  };
  try {
    assert.deepEqual(await read({ number: 1, body: 'x', state: 'open', labels: [{ name: 'suggestion' }] }), { number: 1, body: 'x', status: 'open' });
    assert.equal((await read({ body: 'x', state: 'closed', labels: [{ name: 'suggestion' }] })).status, 'closed');
    assert.equal((await read({ body: 'x', state: 'closed', labels: [{ name: 'approved' }] })).status, 'approved');
    // approved even if closing the issue afterwards failed
    assert.equal((await read({ body: 'x', state: 'open', labels: [{ name: 'approved' }] })).status, 'approved');
  } finally {
    globalThis.fetch = real;
  }
});
