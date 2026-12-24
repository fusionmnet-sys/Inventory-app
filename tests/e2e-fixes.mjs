// Browser checks for bugs found in code review. Each step uses its own fresh phone.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('This test needs Playwright.'); process.exit(2); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
let mode = 'ok';
const server = createServer(async (req, res) => {
  if (mode === 'hang') return;
  if (mode === '429') { res.writeHead(429); res.end('Too many'); return; }
  const p = decodeURIComponent(req.url.split('?')[0]).replace('/inventory-app/', '') || 'index.html';
  try {
    let body = await readFile(path.join(root, p));
    if (mode === 'new' && p === 'sw.js') body = String(body).replace(/const VERSION = '.*?'/, "const VERSION = 'next'");
    if (mode === 'new' && p === 'index.html') body = String(body).replace('<title>Kitchen Stock', '<title data-new>Kitchen Stock');
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/inventory-app/`;
const browser = await chromium.launch();
let bad = 0; let good = 0;
async function step(name, fn, sample = true) {
  mode = 'ok';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(5000);
  const t = (id, text) => (text ? p.getByTestId(id).filter({ hasText: text }) : p.getByTestId(id));
  try {
    await p.goto(url); if (sample) { await t('load-sample').click(); await t('ingredient-row').first().waitFor(); }
    await fn(p, t, ctx); good += 1; console.log('ok   ' + name);
  } catch (e) { bad += 1; console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 5).join('\n     ')}`); }
  await ctx.close();
}
const count = async (p, t, name, n) => { await t('tab-count').click(); await t('count-row', name).getByTestId('count-input').fill(String(n)); };
const progress = (p) => p.locator('.progress').innerText();
const file = (name, state) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kitchen-stock-v1')));

await step('a tick clears after a new count', async (p, t) => {
  await t('tab-shop').click(); await t('shop-row', 'Ground beef').getByRole('checkbox').check();
  await count(p, t, 'Ground beef', 3); await t('count-save').click(); await t('tab-shop').click();
  assert.equal(await t('shop-row', 'Ground beef').getByRole('checkbox').isChecked(), false);
});
await step('sample kitchen is not offered over real recipes', async (p, t) => {
  await p.evaluate(() => { const k = 'kitchen-stock-v1'; const s = JSON.parse(localStorage.getItem(k)); s.ingredients = []; localStorage.setItem(k, JSON.stringify(s)); });
  await p.reload(); await t('add-ingredient').waitFor(); assert.equal(await t('load-sample').count(), 0);
});
await step('two tabs counting keep both counts', async (p, t, ctx) => {
  await count(p, t, 'Ground beef', 3); await count(p, t, 'Romaine', 2);
  const q = await ctx.newPage(); await q.goto(url + '#count'); const u = (id, x) => (x ? q.getByTestId(id).filter({ hasText: x }) : q.getByTestId(id));
  await u('count-row').first().waitFor(); assert.match(await progress(q), /^2 of/);
  await count(p, t, 'Heavy cream', 1); await count(q, u, 'Ground beef', 4); await u('count-save').click();
  await q.waitForTimeout(200); assert.match(await progress(q), /^1 of/); // cream, typed in the other tab, is still waiting
});
await step('backup works on the first tap after changing a setting', async (p, t) => {
  await t('tab-more').click(); await t('set-target').fill('28');
  const [d] = await Promise.all([p.waitForEvent('download'), t('export-backup').click()]);
  assert.equal(JSON.parse(await readFile(await d.path(), 'utf8')).settings.targetPct, 28);
});
await step('undo import brings back the count and the first data', async (p, t) => {
  const first = await state(p); await count(p, t, 'Ground beef', 3); await t('tab-more').click();
  for (const n of ['Wrong', 'Right']) {
    await t('import-file').setInputFiles(file('b.json', { ...first, ingredients: [{ ...first.ingredients[0], name: n }], recipes: [] }));
    await t('import-confirm').click(); await p.waitForTimeout(200);
  }
  assert.equal((await state(p)).ingredients[0].name, 'Right');
  await t('import-undo').click(); await p.waitForTimeout(200); assert.equal((await state(p)).ingredients[0].name, 'Wrong');
  await t('import-undo').click(); await p.waitForTimeout(200);
  assert.deepEqual((await state(p)).ingredients, first.ingredients);
  await t('tab-count').click(); assert.match(await progress(p), /^1 of/);
});
await step('Back twice with unsaved edits stays in the app', async (p, t) => {
  await t('ingredient-row').first().click(); await t('ing-onhand').fill('7');
  await p.evaluate(() => history.back()); await t('confirm-no').waitFor(); await p.evaluate(() => history.back()); await p.waitForTimeout(300);
  if (await t('confirm-no').isVisible()) await t('confirm-no').click();
  await t('ing-save').click(); await t('ingredient-row').first().waitFor(); assert.ok(p.url().startsWith(url));
});
await step('an empty app makes no backup', async (p, t) => {
  await t('tab-more').click(); await t('export-backup').click(); await p.waitForTimeout(200);
  assert.match(await t('toast').innerText(), /nothing to back up/i);
}, false);
await step('an amount of 0 is not called Good', async (p, t) => {
  await t('tab-recipes').click(); await t('recipe-row').first().click(); await t('line-qty').first().fill('0');
  assert.equal(await t('rec-pct').innerText(), '–'); await t('rec-save').click(); assert.match(await t('form-error').innerText(), /above 0/);
});
for (const m of ['hang', '429']) {
  await step(`opens fast from the saved copy when the network is bad (${m})`, async (p, t) => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); mode = m;
    const start = Date.now(); await p.reload(); await t('ingredient-row').first().waitFor(); assert.ok(Date.now() - start < 3000);
  });
}
await step('an update arrives whole, and data stays', async (p, t) => {
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); await p.reload(); await t('ingredient-row').first().waitFor();
  mode = 'new'; await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
  await p.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting));
  await p.reload(); await p.waitForFunction(() => document.querySelector('title[data-new]')); await t('ingredient-row').first().waitFor();
});
await browser.close(); server.closeAllConnections(); server.close();
console.log(`\n${good} passed, ${bad} failed`); process.exitCode = bad ? 1 : 0;
