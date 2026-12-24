import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../../server/hub.mjs';

async function start(dataDir) {
  const hub = createHub({ dataDir }); await new Promise((r) => hub.server.listen(0, '127.0.0.1', r)); const { port } = hub.server.address(); const url = `http://127.0.0.1:${port}`;
  const post = (path, body, headers = {}) => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { ...hub, url, port, post, auth: { authorization: `Bearer ${hub.key}` }, state: async () => (await (await fetch(url + '/api/state')).json()).state };
}
test('the hub takes readings, keeps them, and guards the door', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-')); let hub = await start(dir); t.after(() => { hub.stop(); rmSync(dir, { recursive: true, force: true }); });
  const one = { sensor: 'line-1', grams: 2500 };
  assert.equal((await hub.post('/api/readings', one)).status, 401);
  assert.equal((await hub.post('/api/readings', one, { authorization: 'Bearer nope' })).status, 401);
  assert.equal((await hub.post('/api/readings', { sensor: 'line-1' }, hub.auth)).status, 400);
  assert.deepEqual((await hub.state()).sensors, {});
  assert.equal((await hub.post('/api/readings', one, hub.auth)).status, 200);
  assert.equal((await hub.state()).sensors['line-1'].g, 2500);

  const spot = (sensor) => ({ sensor, full: 5, low: 1, tare: 0 }); const save = { type: 'save', item: { name: 'Kale', unit: 'lb', front: spot('line-1'), back: spot('store-1') } };
  assert.equal((await hub.post('/api/actions', save, { 'content-type': 'text/plain' })).status, 415); // what another website could send
  assert.equal((await hub.post('/api/actions', save)).status, 200);
  assert.equal((await hub.post('/api/actions', save)).status, 400);
  assert.equal((await hub.post('/api/actions', { x: 'y'.repeat(70_000) })).status, 413);

  assert.equal((await fetch(hub.url + '/dashboard/')).status, 200);
  const raw = (path) => new Promise((ok, no) => request({ port: hub.port, host: '127.0.0.1', path }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no).end());
  for (const p of ['/data/device-key.txt', '/server/hub.mjs', '/package.json', '/dashboard/../package.json', '/dashboard/%2e%2e/package.json', '/dashboard/..%2fpackage.json', '/v2/%00', '/%']) assert.ok([400, 404].includes(await raw(p)), p);

  const { key } = hub; hub.stop(); hub = await start(dir); // same data and key after a restart
  assert.equal(hub.key, key); const after = await hub.state(); assert.equal(after.items[0].name, 'Kale'); assert.equal(after.sensors['line-1'].g, 2500);
});
test('a damaged file stops the hub instead of being wiped', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-')); t.after(() => rmSync(dir, { recursive: true, force: true })); writeFileSync(join(dir, 'line.json'), '{oops'); assert.throws(() => createHub({ dataDir: dir }));
});
