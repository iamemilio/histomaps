import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadAppearance, setAppearance, type Appearance } from '../src/lib/theme.ts';

const stored = new Map<string, string>();
const root = { dataset: {} as { theme?: string } };
Object.assign(globalThis, {
  document: { documentElement: root },
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  },
});

// the script in index.html that applies the choice before the page is drawn
const early = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))![1];

test('the device setting is the default, and can be gone back to', () => {
  assert.equal(loadAppearance(), 'device');
  setAppearance('dark');
  setAppearance('device');
  assert.equal(loadAppearance(), 'device');
  assert.equal(root.dataset.theme, undefined);
});

test('a chosen theme is applied again when the page loads', () => {
  for (const choice of ['light', 'dark', 'device'] as Appearance[]) {
    setAppearance(choice);
    const applied = root.dataset.theme;
    delete root.dataset.theme;
    new Function(early)();
    assert.equal(root.dataset.theme, applied, choice);
    assert.equal(loadAppearance(), choice);
  }
});
