// Drives version 2 in a real browser: node tests/e2e-v2.mjs
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, cpSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8946; const url = `http://127.0.0.1:${PORT}/`; const repo = new URL('../', import.meta.url).pathname;
const site = mkdtempSync(join(tmpdir(), 'kitchen-')); // a copy, so one test can swap old files for new ones
const put = () => { for (const f of ['index.html', 'css', 'js', 'icons', 'sw.js', 'manifest.webmanifest', 'v2']) cpSync(repo + f, join(site, f), { recursive: true }); };
put();
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', site], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch(); let bad = 0; const only = process.argv[2];
async function check(name, fn) {
  if (only && !name.includes(only)) return;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true }); const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.setDefaultTimeout(8000);
  try { await fn(p, (x) => p.getByTestId(x), ctx); assert.deepEqual(errors, []); console.log('ok   ', name); } catch (e) { bad += 1; console.log('FAIL ', name, '\n     ', e.message.split('\n').slice(0, 5).join('\n      ')); } finally { await ctx.close(); }
}
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kitchen2-data')));
const sample = async (p, t) => { await p.goto(url + 'v2/'); await t('load-sample').click(); await t('todo-gap').first().waitFor(); };
const saved = (t, text) => t('toast').filter({ hasText: text }).waitFor();

await check('add a supplier and an item, app works out the truck and the gap', async (p, t) => {
  await p.goto(url + 'v2/'); await t('tab-orders').click(); await t('add-supplier').click(); await t('sup-name').fill('Sysco');
  const wd = await p.evaluate(() => new Date().getDay()); await t('sup-day').nth((wd + 4) % 7).check({ force: true }); await t('sheet-save').click(); await t('supplier-row').waitFor();
  await t('tab-stock').click(); await t('add-ingredient').click(); await t('ing-name').fill('Ground beef'); await t('ing-onhand').fill('10'); await t('ing-packcost').fill('56'); await t('ing-packqty').fill('10');
  assert.match(await t('ing-unitcost').innerText(), /\$5\.60/); await t('ing-perday').fill('7'); await t('ing-supplier').selectOption({ label: 'Sysco' }); await t('sheet-save').click();
  await p.getByText('Runs out early').waitFor(); await t('tab-today').click(); assert.match(await t('todo-gap').innerText(), /Ground beef runs out tomorrow/); assert.match(await t('todo-gap').innerText(), /18 lb/); // 4 days x 7, less 10
});
await check('send an order, mark it, run late, check it in short with a new price', async (p, t) => {
  await sample(p, t); await t('tab-orders').click(); const card = t('order-card').filter({ hasText: 'Main Street' }); await card.getByTestId('order-packs').first().fill('6'); await card.getByTestId('send-order').click();
  assert.match(await t('order-text').inputValue(), /Ground beef: 6 × 10 lb/); await t('sheet-save').click(); await saved(t, 'Ordered'); assert.equal(await t('sent-order').count(), 2); assert.equal(await card.count(), 0);
  await t('sent-order').filter({ hasText: 'Main Street' }).click(); await t('move-date').fill('2020-01-01'); await t('order-late').click(); await p.getByText('Late', { exact: true }).waitFor(); await t('tab-today').click(); await t('todo-truck').click();
  await t('got-packs').first().fill('5'); await t('got-cost').first().fill('60'); await t('sheet-save').click(); await saved(t, 'Put away'); const beef = (await state(p)).ingredients.find((i) => i.name === 'Ground beef'); assert.equal(beef.onHand, 59); assert.equal(beef.packCost, 60);
  await t('undo').click(); await saved(t, 'Undone'); assert.equal((await state(p)).ingredients.find((i) => i.name === 'Ground beef').onHand, 9);
});
await check('waste and sales come off the stock', async (p, t) => {
  await sample(p, t); await t('quick-waste').click(); await t('waste-item').selectOption({ label: 'Ground beef' }); await t('waste-qty').fill('16'); await t('waste-unit').selectOption('oz'); await t('sheet-save').click(); await saved(t, '$5.60');
  await t('quick-sales').click(); await t('sold-qty').nth(1).fill('4'); assert.equal(await t('sales-total').innerText(), '$60.00'); await t('sheet-save').click(); await saved(t, 'Stock is updated'); assert.equal((await state(p)).ingredients.find((i) => i.name === 'Ground beef').onHand, 6.5); // 9 - 1 - 4 x 6 oz
});
await check('count keeps a half-done count, then saves it', async (p, t) => {
  await sample(p, t); await t('quick-count').click(); await t('count-input').first().fill('99'); await p.reload(); assert.equal(await t('count-input').first().inputValue(), '99'); assert.match(await t('count-progress').innerText(), /^1 of 12/); await t('count-save').click(); await saved(t, 'Saved'); assert.equal((await state(p)).ingredients.find((i) => i.name === 'Burger buns').onHand, 99);
});
await check('backup run: list, stores, map links, bought', async (p, t) => {
  await sample(p, t); await t('quick-store').click(); await t('gap-row').first().waitFor(); await t('town').fill('Toledo'); assert.match(await t('near-link').first().getAttribute('href'), /google\.com\/maps.*Gordon.*Toledo/); await t('add-store').click(); await t('store-name').fill('Gordon'); await t('store-phone').fill('(555) 010-2000'); await t('sheet-save').click(); await t('store-card').waitFor(); assert.equal(await p.getByRole('link', { name: 'Call' }).getAttribute('href'), 'tel:5550102000');
  await t('bought').click(); await t('bought-qty').first().fill('8'); await t('sheet-save').click(); await saved(t, 'Added to stock'); assert.equal((await state(p)).ingredients.find((i) => i.name === 'Ground beef').onHand, 17);
});
await check('dish form: live cost, errors, back button asks first', async (p, t) => {
  await sample(p, t); await t('tab-menu').click(); await t('recipe-row').filter({ hasText: 'penne' }).click(); assert.equal(await t('rec-pct').innerText(), '9.1%'); await t('rec-price').fill('abc'); await t('sheet-save').click(); await t('form-error').waitFor(); await p.goBack(); await t('confirm-no').click(); assert.equal(await t('rec-price').inputValue(), 'abc'); await p.goBack(); await t('confirm-yes').click(); await t('recipe-row').first().waitFor(); assert.equal(await p.locator('#sheet[open]').count(), 0);
});
await check('backup file out and in, erase, bad file refused', async (p, t) => {
  await sample(p, t); await t('tab-more').click(); await p.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); }); const [d] = await Promise.all([p.waitForEvent('download'), t('export-backup').click()]); const f = await d.path(); assert.equal(JSON.parse(readFileSync(f)).ingredients.length, 12);
  await t('clear-all').click(); await t('confirm-yes').click(); await saved(t, 'erased'); assert.equal((await state(p)).ingredients.length, 0); await t('import-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await t('form-error').waitFor(); await t('import-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(f) }); await t('confirm-yes').click(); await saved(t, 'backup is here'); assert.equal((await state(p)).ingredients.length, 12);
});
await check('brings version 1 stock over and leaves version 1 alone', async (p, t) => {
  await p.goto(url); const { sampleState } = await import('../js/sample.js'); const raw = JSON.stringify(sampleState()); await p.evaluate((r) => localStorage.setItem('kitchen-stock-v1', r), raw); await p.goto(url + 'v2/'); await t('bring-v1').click(); await saved(t, 'version 1'); assert.equal((await state(p)).ingredients.length, 12); assert.equal(await p.evaluate(() => localStorage.getItem('kitchen-stock-v1')), raw);
});
await check('names with code in them stay plain text', async (p, t) => {
  await p.goto(url + 'v2/'); await t('tab-stock').click(); await t('add-ingredient').click(); await t('ing-name').fill('<img src=x onerror=window.bad=1>'); await t('sheet-save').click(); await t('ingredient-row').waitFor(); assert.equal(await p.evaluate(() => window.bad), undefined); assert.equal(await p.locator('main img').count(), 0);
});
await check('no sideways scroll at 320px, light or dark, and big enough buttons', async (p, t) => {
  await sample(p, t); await p.setViewportSize({ width: 320, height: 640 }); for (const k of ['today', 'stock', 'orders', 'menu', 'more', 'count', 'backup']) { await p.goto(`${url}v2/#${k}`); await p.waitForTimeout(80); const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('button,a,input:not([type=file]),select')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.height < 43.5 || b.width < 43.5); }).map((e) => e.outerHTML.slice(0, 90)) })); assert.ok(r.over <= 0, `${k} is ${r.over}px too wide`); assert.deepEqual(r.small, [], k); }
});
await check('works with no signal', async (p, t, ctx) => {
  await sample(p, t); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller); await ctx.setOffline(true); await p.reload(); await t('todo-gap').first().waitFor(); assert.ok(await p.evaluate(() => document.fonts.check('700 20px Manrope')));
});
await check('a phone that already has the old version 1 still reaches version 2', async (p, t) => {
  rmSync(site, { recursive: true }); execSync(`mkdir -p ${site} && git -C ${repo} archive 0dbd1ba index.html css js icons sw.js manifest.webmanifest | tar x -C ${site}`);
  await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller); put(); // the new release goes live
  await p.goto(url + 'v2/'); await t('load-sample').waitFor({ timeout: 15000 }); assert.match(await p.title(), /Kitchen 2/);
  await p.goto(url); await p.getByRole('heading').first().waitFor(); assert.doesNotMatch(await p.title(), /Kitchen 2/); assert.equal(await p.evaluate(async () => (await caches.keys()).length), 2);
});
await browser.close(); server.kill(); rmSync(site, { recursive: true, force: true }); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
