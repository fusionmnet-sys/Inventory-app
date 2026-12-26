// Drives the line dashboard in a real browser: first the sample, then a real hub with scales reporting.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../server/hub.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(join(tmpdir(), 'hub-')); const hub = createHub({ dataDir: dir }); await new Promise((r) => hub.server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${hub.server.address().port}/dashboard/`; const browser = await chromium.launch();
const weigh = async (list) => assert.equal((await fetch(new URL('../api/readings', url), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${hub.key}` }, body: JSON.stringify(list) })).status, 200);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('status of 400')) errors.push(m.text()); });
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + '.png'), fullPage: true }); };
  const see = (text, root = page) => root.getByText(text).first().waitFor({ timeout: 6000 });

  await page.goto(url + '?demo'); await see('Refill Spring mix'); await see('Last of the Feta'); await shot('demo');
  for (const width of [360, 700, 1280]) { await page.setViewportSize({ width, height: 900 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}`); if (width < 1280) await shot(`demo-${width}`); }
  const first = () => page.locator('#rows .name').first().textContent();
  assert.equal(await first(), 'Romaine'); await page.getByRole('button', { name: 'Time left' }).click(); assert.equal(await first(), 'Spring mix'); await page.getByRole('button', { name: 'Time left' }).click(); await page.getByRole('button', { name: 'Time left' }).click(); assert.equal(await first(), 'Romaine');
  await page.click('#show-alert'); assert.deepEqual(await page.locator('#rows .name').allTextContents(), ['Spring mix', 'Cherry tomatoes', 'Feta']); await page.fill('#find', 'zzz'); await see('No items match.'); await page.fill('#find', ''); await page.click('#show-all');
  await page.locator('#tasks li', { hasText: 'Refill Spring mix' }).getByRole('button').click();
  await page.getByText('Refill Spring mix').waitFor({ state: 'detached' }); await see(/Spring mix: .* added to the line/);

  await page.goto(url); await see('No items yet'); await weigh([{ sensor: 'line-1', grams: 900 }, { sensor: 'store-1', grams: 9000 }]);
  await page.click('#add'); await page.click('#save'); await see('Type a name.');
  await page.fill('#f-name', '<b>Kale</b>'); await page.selectOption('#f-unit', 'kg'); await page.fill('#f-front-sensor', 'line-1'); await see('Reads 900 g'); await page.click('#f-front-zero'); assert.equal(await page.inputValue('#f-front-tare'), '900');
  await page.fill('#f-front-full', '4'); await page.fill('#f-front-low', '1'); await page.fill('#f-back-sensor', 'store-1'); await page.fill('#f-back-full', '10'); await page.fill('#f-back-low', '2'); await shot('form'); await page.click('#save');
  await see('Refill <b>Kale</b>'); await see('2 of 2');
  await weigh([{ sensor: 'line-1', grams: 3900 }, { sensor: 'store-1', grams: 6000 }]); await see('No action needed. Everything is stocked.'); await see('6 kg', page.locator('#rows'));
  assert.deepEqual(errors, []);
  await page.route('**/api/state', (r) => r.abort()); await see(/Can’t reach the hub. These numbers are from/); await see('6 kg', page.locator('#rows')); await page.unroute('**/api/state'); await page.locator('#notice').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /^Edit/ }).click(); await page.click('#remove'); await page.click('#remove'); await see('No items yet');
  console.log('Dashboard: all good');
} finally { await browser.close(); hub.stop(); rmSync(dir, { recursive: true, force: true }); }
