import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { expected } from '../tools/stamp.mjs';
test('sw.js has a fresh version (if this fails, run: npm run stamp)', () => {
  const { sw, version } = expected();
  assert.ok(sw.includes(`const VERSION = '${version}';`));
});
test('every script is saved for offline use', () => {
  const { files } = expected();
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(files.includes('js/' + f), f);
});
