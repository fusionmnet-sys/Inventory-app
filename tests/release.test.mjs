import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { expected } from '../tools/stamp.mjs';
for (const dir of ['', 'v2/']) {
test(`${dir}sw.js has a fresh version (if this fails, run: npm run stamp)`, () => {
  const { sw, version } = expected(dir);
  assert.ok(sw.includes(`const VERSION = '${version}';`));
});
test(`every ${dir} script is saved for offline use`, () => {
  const { files } = expected(dir);
  for (const f of readdirSync(new URL(`../${dir}js/`, import.meta.url))) assert.ok(files.includes('js/' + f), f);
});
}
