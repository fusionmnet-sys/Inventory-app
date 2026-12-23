// Gives sw.js a new version when any app file changes, so phones fetch the update.
// Run: npm run stamp
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
export function expected() {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const files = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  const hash = createHash('sha256').update(sw.replace(/const VERSION = '.*?';/, ''));
  for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
  return { sw, files, version: hash.digest('hex').slice(0, 10) };
}
if (process.argv[1]?.endsWith('stamp.mjs')) {
  const { sw, version } = expected();
  writeFileSync(new URL('sw.js', root), sw.replace(/const VERSION = '.*?';/, `const VERSION = '${version}';`));
  console.log('Version', version);
}
