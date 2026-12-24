// Where the numbers come from: the hub when there is one, or the demo.
import { createDemo } from './demo.js';

const API = '../api/';
async function ask(path, options = {}) {
  const res = await fetch(API + path, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
  const json = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
  return { status: res.status, json };
}
const hub = {
  demo: false,
  async read() { const { status, json } = await ask('state'); if (status !== 200 || !json?.state) throw new Error(`Hub answered ${status}`); return json; },
  async act(action) {
    try { const { json } = await ask('actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) }); return json ?? { ok: false, error: 'The hub could not save that.' }; }
    catch { return { ok: false, error: 'Can’t reach the hub, so this was not saved. Try again.' }; }
  },
};
/** The demo shows only when asked for, or when this site plainly has no hub. A hub that is down never turns into made-up numbers. */
export async function pickSource() {
  if (new URLSearchParams(location.search).has('demo')) return createDemo();
  try { const { status, json } = await ask('state'); if (status === 404 && !json) return createDemo(); } catch { /* the hub may be restarting: keep trying it */ }
  return hub;
}
