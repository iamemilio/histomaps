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
    assert.deepEqual(await read({ body: 'x', state: 'open', labels: [{ name: 'suggestion' }] }), { body: 'x', status: 'open' });
    assert.equal((await read({ body: 'x', state: 'closed', labels: [{ name: 'suggestion' }] })).status, 'closed');
    assert.equal((await read({ body: 'x', state: 'closed', labels: [{ name: 'published' }] })).status, 'published');
    // published even if closing the issue afterwards failed
    assert.equal((await read({ body: 'x', state: 'open', labels: [{ name: 'published' }] })).status, 'published');
  } finally {
    globalThis.fetch = real;
  }
});
