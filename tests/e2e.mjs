// Drives the real app in a phone-size browser. Run: npm run test:e2e
// Needs Playwright with Chromium already on this machine; the app itself needs nothing.
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/inventory-app/';
const KEY = 'kitchen-stock-v1';

function loadPlaywright() {
  const places = [import.meta.url];
  try { places.push(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'x.js')); } catch { /* no npm */ }
  for (const p of places) { try { return createRequire(p)('playwright'); } catch { /* try next */ } }
  console.error('Playwright was not found. Install it with "npm install -g playwright", then "playwright install chromium".');
  process.exit(2);
}
const { chromium } = loadPlaywright();

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const notFound = [];
let server; let port = 0;
async function startServer() {
  server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, p.slice(BASE.length) || 'index.html');
    try {
      if (!p.startsWith(BASE) || !(file + path.sep).startsWith(ROOT + path.sep)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(body);
    } catch { notFound.push(p); res.writeHead(404); res.end('not found'); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  port = server.address().port;
}
const stopServer = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });

const tmp = await mkdtemp(path.join(tmpdir(), 'kitchen-e2e-'));
await startServer();
const origin = `http://127.0.0.1:${port}`; const url = origin + BASE;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
// Headless has no share sheet; make sure the plain download path is the one used.
await ctx.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }); });
const outside = []; const errors = []; let offline = false;
ctx.on('request', (r) => { const u = r.url(); if (/^(https?|wss?):/.test(u) && !u.startsWith(url)) outside.push(u); });
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
page.on('console', (m) => { if (m.type() === 'error' && !offline) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`uncaught: ${e.stack || e.message}`));
page.on('dialog', (d) => { errors.push(`browser pop-up used: ${d.message()}`); d.accept(); });

const t = (id, scope = page) => scope.getByTestId(id);
const tab = (n) => t(`tab-${n}`).click();
const row = (id, text) => t(id).filter({ hasText: text });
const saved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const items = async () => { const s = await saved(); return { settings: s.settings, ingredients: s.ingredients, recipes: s.recipes }; };
const has = async (loc, re) => { await loc.first().waitFor(); const s = (await loc.first().innerText()).replace(/\s+/g, ' '); assert.match(s, re); };
async function eventually(fn) { let last; for (let i = 0; i < 40; i += 1) { try { return await fn(); } catch (e) { last = e; await page.waitForTimeout(100); } } throw last; }
async function pick(select, text) {
  const value = await select.locator('option').evaluateAll((os, x) => os.find((o) => o.textContent.includes(x))?.value, text);
  assert.ok(value, `no option "${text}"`); await select.selectOption(value);
}
async function fillIngredient(v) {
  await t('ing-name').fill(v.name); await t('ing-unit').selectOption(v.unit);
  await t('ing-packcost').fill(v.cost); await t('ing-packqty').fill(v.qty); await t('ing-onhand').fill(v.onHand); await t('ing-low').fill(v.low);
  if (v.bridgeQty) {
    if (!(await t('ing-bridgeqty').isVisible())) await t('ing-more').locator('summary').click();
    await t('ing-bridgeqty').fill(v.bridgeQty); await t('ing-bridgeunit').selectOption(v.bridgeUnit); await t('ing-yield').fill(v.yield);
  }
}
async function addIngredient(v) { await tab('stock'); await t('add-ingredient').click(); await fillIngredient(v); await t('ing-save').click(); await row('ingredient-row', v.name).waitFor(); }
async function addLine(n, name, qty, unit) {
  if (await t('rec-line').count() <= n) await t('add-line').click();
  const l = t('rec-line').nth(n); await pick(t('line-ingredient', l), name); await t('line-qty', l).fill(qty); await t('line-unit', l).selectOption(unit); return l;
}
async function confirmImport() {
  await eventually(async () => assert.ok(await t('confirm-yes').isVisible() || await t('import-confirm').isVisible(), 'no confirm step'));
  if (await t('confirm-yes').isVisible()) await t('confirm-yes').click(); else await t('import-confirm').click();
  if (await t('confirm-yes').isVisible()) await t('confirm-yes').click();
}
async function noSideScroll(where) {
  const w = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
  assert.ok(w <= 320, `${where} is ${w}px wide on a 320px phone`);
}
let pass = 0; const failed = [];
async function step(name, fn) {
  try { await fn(); pass += 1; console.log(`ok   ${name}`); } catch (e) {
    failed.push(name); console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 8).join('\n     ')}`);
    await page.screenshot({ path: path.join(tmp, `fail-${failed.length}.png`) }).catch(() => {});
    offline = false; await page.goto(url).catch(() => {}); // start the next step from a clean screen
  }
}
let backup; let before;

await step('opens empty with an add button and sample offer', async () => {
  await page.goto(url); await t('add-ingredient').waitFor(); await t('load-sample').first().waitFor(); assert.equal(await t('ingredient-row').count(), 0);
});
await step('add flour: $40 for 50 lb shows $0.80', async () => {
  await tab('stock'); await t('add-ingredient').click();
  await fillIngredient({ name: 'Flour', unit: 'lb', cost: '40', qty: '50', onHand: '30', low: '20' });
  await has(t('ing-unitcost'), /\$0\.80/); // 40/50
  await t('ing-save').click(); await has(row('ingredient-row', 'Flour'), /30 lb/); await has(row('ingredient-row', 'Flour'), /\$0\.80/);
});
await step('add onions with bridge and yield', () => addIngredient({ name: 'Onions', unit: 'each', cost: '12', qty: '50', onHand: '100', low: '20', bridgeQty: '8', bridgeUnit: 'oz', yield: '80' }));
await step('bad number is shown, not saved as zero', async () => {
  await tab('stock'); await t('add-ingredient').click();
  await fillIngredient({ name: 'Broken', unit: 'lb', cost: 'abc', qty: '5', onHand: '1', low: '0' }); await t('ing-save').click();
  await t('form-error').first().waitFor(); assert.equal((await saved()).ingredients.length, 2);
  await t('ing-cancel').click(); await t('confirm-yes').click(); await t('add-ingredient').waitFor(); // unsaved warning
});
await step('edit onions: $15 for 50 is $0.30 each', async () => {
  await row('ingredient-row', 'Onions').click(); assert.equal(await t('ing-bridgeqty').inputValue(), '8');
  await t('ing-packcost').fill('15'); await t('ing-save').click(); await has(row('ingredient-row', 'Onions'), /\$0\.30/);
  const o = (await saved()).ingredients.find((i) => i.name === 'Onions');
  assert.deepEqual([o.packCost, o.packQty, o.bridgeQty, o.bridgeUnit, o.yieldPct], [15, 50, 8, 'oz', 80]);
});
await step('quick count: draft survives tab switch and reload, only touched rows save', async () => {
  await tab('count'); await t('count-input', row('count-row', 'Flour')).fill('12');
  await has(page.locator('body'), /1 of 2/);
  await tab('shop'); await tab('count'); assert.equal(await t('count-input', row('count-row', 'Flour')).inputValue(), '12');
  await page.reload(); await eventually(async () => assert.equal(await t('count-input', row('count-row', 'Flour')).inputValue(), '12'));
  await t('count-save').click();
  await eventually(async () => {
    const [f, o] = ['Flour', 'Onions'].map(((s) => (n) => s.ingredients.find((i) => i.name === n))(await saved()));
    assert.equal(f.onHand, 12); assert.ok(f.countedAt); assert.equal(o.onHand, 100); assert.equal(o.countedAt, null);
  });
});
await step('count: junk is refused; plus and minus never go below 0', async () => {
  await tab('count'); const r = row('count-row', 'Flour');
  await t('count-input', r).fill('abc'); await t('count-save').click(); await page.waitForTimeout(300);
  assert.equal((await saved()).ingredients.find((i) => i.name === 'Flour').onHand, 12);
  await t('count-input', r).fill('0'); await t('count-minus', r).click(); assert.equal(await t('count-input', r).inputValue(), '0');
  await t('count-plus', r).click(); assert.ok(Number(await t('count-input', r).inputValue()) > 0);
  await t('count-input', r).fill('');
});
await step('low list: flour needs 28 lb, 1 pack, $40', async () => { // 2*20-12 = 28; one 50 lb bag
  await tab('stock'); await has(row('ingredient-row', 'Flour'), /low/i);
  await tab('shop'); await t('shop-row').first().waitFor(); assert.equal(await t('shop-row').count(), 1);
  await has(t('shop-row'), /Flour/); await has(t('shop-row'), /28 lb/); await has(t('shop-row'), /\$40\.00/); await has(t('shop-total'), /\$40\.00/);
  await t('shop-row').getByRole('checkbox').check(); await page.reload(); await eventually(async () => assert.ok(await t('shop-row').getByRole('checkbox').isChecked()));
});
await step('recipe: cost per dish and percent', async () => {
  // Flour 32 oz = 2 lb x 0.80 = 1.60. Onion 16 oz = 2 each x 0.30 = 0.60, /0.80 yield = 0.75.
  // Total 2.35, 5 portions = 0.47. Price 2.00: 23.5%, profit 1.53. At 30%: 0.47/0.30 = 1.5667.
  await tab('recipes'); await t('add-recipe').click(); await t('rec-name').fill('Onion bread'); await t('rec-portions').fill('5'); await t('rec-price').fill('2');
  const a = await addLine(0, 'Flour', '32', 'oz'); const b = await addLine(1, 'Onions', '16', 'oz');
  await has(t('line-cost', a), /\$1\.60/); await has(t('line-cost', b), /\$0\.75/);
  await has(t('rec-total'), /\$2\.35/); await has(t('rec-perportion'), /\$0\.47/); await has(t('rec-pct'), /23\.5\s?%/); await has(t('rec-profit'), /\$1\.53/); await has(t('rec-suggested'), /\$1\.57/);
  await t('rec-save').click(); const r = row('recipe-row', 'Onion bread'); await has(r, /\$0\.47/); await has(r, /23\.5\s?%/); await has(r, /good/i);
});
await step('changing a price changes the recipe', async () => {
  // Flour $60/50 = 1.20 x 2 = 2.40; +0.75 = 3.15; /5 = 0.63; /2.00 = 31.5%, over the 30% target.
  await tab('stock'); await row('ingredient-row', 'Flour').click(); await t('ing-packcost').fill('60'); await t('ing-save').click(); await t('add-ingredient').waitFor();
  await tab('recipes'); const r = row('recipe-row', 'Onion bread'); await has(r, /\$0\.63/); await has(r, /31\.5\s?%/); await has(r, /high/i);
});
await step('reload keeps everything', async () => {
  before = await items(); assert.equal(before.ingredients.length, 2); assert.equal(before.recipes.length, 1);
  await page.reload(); await tab('stock'); await t('ingredient-row').first().waitFor(); assert.equal(await t('ingredient-row').count(), 2); assert.deepEqual(await items(), before);
});
await step('export downloads a dated backup', async () => {
  await tab('more'); const [d] = await Promise.all([page.waitForEvent('download'), t('export-backup').click()]);
  assert.match(d.suggestedFilename(), /^kitchen-backup-\d{4}-\d\d-\d\d\.json$/); backup = path.join(tmp, d.suggestedFilename()); await d.saveAs(backup);
  const j = JSON.parse(await readFile(backup, 'utf8')); assert.equal(j.app, 'kitchen-stock'); assert.deepEqual(j.ingredients, before.ingredients); assert.deepEqual(j.recipes, before.recipes);
});
await step('bad files are refused and nothing changes', async () => {
  const files = { 'junk.json': 'not a backup {', 'other.json': '{"app":"todo","version":1}' };
  const j = JSON.parse(await readFile(backup, 'utf8')); j.ingredients[0].packCost = -5; files['negative.json'] = JSON.stringify(j);
  for (const [name, text] of Object.entries(files)) {
    const f = path.join(tmp, name); await writeFile(f, text); await page.goto('about:blank'); await page.goto(`${url}#more`); await t('import-file').setInputFiles(f);
    await eventually(async () => assert.ok(await page.locator('[role=alert]:visible, [data-testid=toast]:visible, dialog[open]').filter({ hasText: /\w/ }).count() > 0, `${name}: no message`));
    assert.equal(await t('import-confirm').isVisible(), false, `${name}: offered to import it`); assert.deepEqual(await items(), before);
  }
  await page.goto('about:blank'); await page.goto(url);
});
await step('clear all asks first, then empties', async () => {
  await tab('more'); await t('clear-all').click(); await t('confirm-no').click(); assert.deepEqual(await items(), before);
  await t('clear-all').click(); await t('confirm-yes').click(); await tab('stock'); await eventually(async () => assert.equal(await t('ingredient-row').count(), 0));
});
await step('import brings the same data back', async () => {
  await tab('more'); await t('import-file').setInputFiles(backup); await confirmImport();
  await eventually(async () => assert.deepEqual(await items(), before));
  await tab('stock'); await t('ingredient-row').first().waitFor(); assert.equal(await t('ingredient-row').count(), 2);
  await tab('recipes'); await has(row('recipe-row', 'Onion bread'), /31\.5\s?%/);
});
await step('HTML in a name is shown as text, never run', async () => {
  const evil = '<img src=x onerror="window.__xss=1">'; const s = JSON.parse(await readFile(backup, 'utf8'));
  s.ingredients[0].name = evil; s.ingredients[0].onHand = 0; s.ingredients[0].low = 5; s.recipes[0].name = `R ${evil}`; s.settings.currency = '<b>';
  const f = path.join(tmp, 'evil.json'); await writeFile(f, JSON.stringify(s));
  await tab('more'); await t('import-file').setInputFiles(f); await page.waitForTimeout(500);
  if (await t('import-confirm').isVisible() || await t('confirm-yes').isVisible()) await confirmImport();
  else { s.settings.currency = '$'; await writeFile(f, JSON.stringify(s)); await t('import-file').setInputFiles(f); await confirmImport(); }
  await eventually(async () => assert.equal((await saved()).ingredients[0].name, evil));
  for (const n of ['stock', 'count', 'shop', 'recipes', 'more']) { await tab(n); await page.waitForTimeout(150); assert.equal(await page.locator('img[src=x]').count(), 0, n); }
  await tab('stock'); await row('ingredient-row', evil).click(); await t('ing-name').waitFor(); await t('ing-cancel').click();
  await tab('recipes'); await row('recipe-row', evil).click(); await t('rec-line').first().waitFor(); assert.equal(await page.locator('img[src=x]').count(), 0); await t('rec-cancel').click();
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});
await step('undo import puts the old data back', async () => {
  await tab('more'); await t('import-undo').click(); await page.waitForTimeout(200); if (await t('confirm-yes').isVisible()) await t('confirm-yes').click();
  await eventually(async () => assert.deepEqual(await items(), before));
});
await step('no sideways scroll at 320px, inputs 16px or more', async () => {
  await page.setViewportSize({ width: 320, height: 568 });
  await addIngredient({ name: 'Extra-long-imported-Sicilian-Castelvetrano-olives-in-brine', unit: 'case', cost: '12345.67', qty: '1', onHand: '1', low: '1234.5' });
  const check = async (where) => {
    await page.waitForTimeout(150); await noSideScroll(where);
    const small = await page.locator('input:visible, select:visible').evaluateAll((els) => els.filter((e) => e.type !== 'checkbox' && e.type !== 'file' && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.dataset.testid || e.id));
    assert.deepEqual(small, [], `${where}: small text makes iPhones zoom`);
  };
  for (const n of ['stock', 'count', 'shop', 'recipes', 'more']) { await tab(n); await check(n); }
  await tab('stock'); await row('ingredient-row', 'Castelvetrano').click(); await t('ing-more').locator('summary').click(); await check('ingredient form'); await t('ing-cancel').click();
  await tab('recipes'); await t('recipe-row').first().click(); await t('rec-line').first().waitFor(); await check('recipe form'); await t('rec-cancel').click();
  await page.setViewportSize({ width: 390, height: 844 });
});
await step('works offline after the first visit', async () => {
  await page.goto(url); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500); await page.reload(); await t('ingredient-row').first().waitFor();
  offline = true; await stopServer(); await ctx.setOffline(true); // the server is really gone
  try {
    await page.reload(); await t('ingredient-row').first().waitFor(); assert.equal(await t('ingredient-row').count(), 3);
    await tab('recipes'); await has(row('recipe-row', 'Onion bread'), /31\.5\s?%/);
    await tab('count'); await t('count-input', row('count-row', 'Flour')).fill('9'); await t('count-save').click();
    await eventually(async () => assert.equal((await saved()).ingredients.find((i) => i.name === 'Flour').onHand, 9));
  } finally { await ctx.setOffline(false); await startServer(); offline = false; }
});
await step('buttons are at least 44px, with labels on every input', async () => {
  const check = async (where) => {
    const bad = await page.evaluate(() => {
      const out = []; const name = (e) => e.dataset.testid || e.id || e.textContent.trim().slice(0, 20) || e.tagName;
      for (const e of document.querySelectorAll('button, a, select, input:not([type=checkbox]):not([type=file]), summary')) {
        const r = e.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 43.5)) out.push(`${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      for (const e of document.querySelectorAll('#main input, #main select')) if (!e.labels.length && !e.getAttribute('aria-label')) out.push(`${name(e)} no label`);
      return [...new Set(out)];
    });
    assert.deepEqual(bad, [], where);
  };
  for (const n of ['stock', 'count', 'shop', 'recipes', 'more']) { await tab(n); await page.waitForTimeout(100); await check(n); }
  await tab('stock'); await t('add-ingredient').click(); await t('ing-more').locator('summary').click(); await check('ingredient form'); await t('ing-cancel').click();
  await tab('recipes'); await t('recipe-row').first().click(); await t('rec-line').first().waitFor(); await check('recipe form'); await t('rec-cancel').click(); await t('add-recipe').waitFor();
});
await step('phone Back button warns before losing edits', async () => {
  await tab('stock'); await row('ingredient-row', 'Flour').click(); await t('ing-low').fill('33'); await page.evaluate(() => history.back());
  await t('confirm-no').click(); assert.equal(await t('ing-low').inputValue(), '33');
  await page.evaluate(() => history.back()); await t('confirm-yes').click(); await t('add-ingredient').waitFor();
  assert.equal((await saved()).ingredients.find((i) => i.name === 'Flour').low, 20);
});
await step('full phone storage: message shown, typing kept, old data safe', async () => {
  await tab('stock'); await row('ingredient-row', 'Flour').click(); await t('ing-low').fill('33');
  await page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await t('ing-save').click(); await has(t('form-error'), /could not save/i); assert.equal(await t('ing-low').inputValue(), '33');
  assert.equal((await saved()).ingredients.find((i) => i.name === 'Flour').low, 20);
  await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await t('ing-save').click(); await t('add-ingredient').waitFor(); assert.equal((await saved()).ingredients.find((i) => i.name === 'Flour').low, 33);
});
await step('deleting a used ingredient marks the recipe Fix and hides the percent', async () => {
  await tab('stock'); await row('ingredient-row', 'Onions').click(); await t('ing-delete').click(); await t('confirm-yes').click(); await t('add-ingredient').waitFor();
  await tab('recipes'); const r = row('recipe-row', 'Onion bread'); await has(r, /fix/i); assert.doesNotMatch(await r.innerText(), /%/);
});
await step('damaged saved data: told plainly, copy kept, app still works', async () => {
  await page.evaluate((k) => localStorage.setItem(k, '{"app":"kitchen-st'), KEY); await page.reload();
  await eventually(async () => assert.match(await page.locator('body').innerText(), /could not be read/i));
  assert.equal(await page.evaluate((k) => localStorage.getItem(`${k}-corrupt`), KEY), '{"app":"kitchen-st');
  await addIngredient({ name: 'Salt', unit: 'lb', cost: '5', qty: '10', onHand: '1', low: '0' });
});
await step('sample kitchen loads on a fresh phone', async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const p = await c.newPage(); p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message)); await p.goto(url); await p.getByTestId('load-sample').first().click(); await p.getByTestId('ingredient-row').first().waitFor();
  assert.ok(await p.getByTestId('ingredient-row').count() >= 10); await p.getByTestId('tab-recipes').click(); await p.getByTestId('recipe-row').first().waitFor(); assert.equal(await p.getByTestId('recipe-row').count(), 3); await c.close();
});
await step('no console errors', async () => assert.deepEqual(errors, []));
await step('no missing files', async () => assert.deepEqual(notFound, []));
await step('no requests to anywhere else', async () => assert.deepEqual(outside, []));

await browser.close(); await stopServer();
console.log(`\n${pass} passed, ${failed.length} failed`);
if (failed.length) { console.log(`Screenshots: ${tmp}`); process.exitCode = 1; } else await rm(tmp, { recursive: true, force: true });
