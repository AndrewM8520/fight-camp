// The server side of phone alerts. The app sends a list of the alerts it wants over the next
// week, and this sends each one when its time comes. It never sees your logs, only the
// wording of the alerts. Kept apart from Netlify so it can be tested with a fake store.
//
// What's stored, where <id> is a random name the app makes up:
//   outbox/<id>          { items, savedAt }
//   device/<id>/<hash>   { endpoint, keys }   one for each phone or laptop with alerts on
//   sent/<id>            [item ids]           only the sender writes this
//   keys/vapid           the key pair that proves to Apple and Google who is sending
import { createHash } from 'node:crypto';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const LATE = 2 * 60 * MINUTE;       // an alert this old is no use any more
const FORGET_AFTER = 14 * DAY;      // since the app last sent a list
const KEEP_SENT = 60;
const MOST = { body: 32_000, items: 40, devices: 10, people: 25 };
// Only the real push services. Without this, anyone could make the server call any address.
const PUSH_SERVICES = /^(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;
const GONE = [404, 410]; // what a push service answers when alerts were turned off on that device

class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const insist = (ok, message, status = 400) => { if (!ok) throw new Refused(status, message); };

const isText = (x, most) => typeof x === 'string' && x.length > 0 && x.length <= most;
const isId = x => typeof x === 'string' && /^[\w-]{32,64}$/.test(x);
const isKey = x => typeof x === 'string' && /^[\w-]{16,120}=*$/.test(x);

function readItem(item) {
  insist(item && isText(item.id, 40) && isText(item.title, 120) && isText(item.body, 400) && isText(item.open, 20) && Number.isFinite(item.at), 'That list of alerts is not valid.');
  const { id, at, title, body, open } = item;
  return { id, at, title, body, open };
}

function readDevice(device) {
  let address = null;
  try { address = new URL(device.endpoint); } catch { /* refused below */ }
  insist(address?.protocol === 'https:' && !address.port && PUSH_SERVICES.test(address.hostname) && device.endpoint.length <= 1000 && isKey(device.keys?.p256dh) && isKey(device.keys?.auth), 'That device address is not valid.');
  return { endpoint: device.endpoint, keys: { p256dh: device.keys.p256dh, auth: device.keys.auth } };
}

const deviceKey = (id, endpoint) => `device/${id}/${createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}`;
const message = ({ id, title, body, open }) => ({ title, body, open, tag: id.split(':')[0] });

// store: a Netlify Blobs store. push: send(keys, device, message), makeKeys().
export function alertServer({ store, push, now = Date.now }) {
  const read = key => store.get(key, { type: 'json' });
  const keysUnder = async prefix => (await store.list({ prefix })).blobs.map(b => b.key);

  // Made on first use. If two requests get here together, both end up with the one that was
  // saved first, because every phone's subscription is tied to it.
  async function vapid() {
    const saved = await read('keys/vapid');
    if (saved) return saved;
    await store.setJSON('keys/vapid', push.makeKeys(), { onlyIfNew: true });
    return read('keys/vapid');
  }

  async function forget(id) {
    const keys = [`outbox/${id}`, `sent/${id}`, ...await keysUnder(`device/${id}/`)];
    await Promise.all(keys.map(key => store.delete(key)));
  }

  // Returns false if the device has turned its alerts off
  async function sendTo(key, content) {
    const device = await read(key);
    if (!device) return false;
    try {
      await push.send(await vapid(), device, content);
      return true;
    } catch (e) {
      if (!GONE.includes(e.statusCode)) throw e;
      await store.delete(key);
      return false;
    }
  }

  async function save({ id, items, device, test }) {
    insist(isId(id) && Array.isArray(items) && items.length <= MOST.items, 'That list of alerts is not valid.');
    const list = items.map(readItem), devices = await keysUnder(`device/${id}/`);
    if (device) {
      const checked = readDevice(device), key = deviceKey(id, checked.endpoint);
      if (!devices.includes(key)) {
        insist(devices.length < MOST.devices, 'Too many devices have alerts on. Turn them off on one first.', 409);
        if (!devices.length) insist((await keysUnder('outbox/')).length < MOST.people, 'This server is full.', 409);
        devices.push(key);
      }
      await store.setJSON(key, checked);
    }
    // A laptop keeps sending lists after the last phone turns its alerts off. Nobody would
    // get them, so there's no reason to keep them.
    if (!devices.length) { await forget(id); return { devices: 0 }; }
    await store.setJSON(`outbox/${id}`, { items: list, savedAt: now() });
    if (test) {
      insist(device, 'Turn alerts on for this device first.');
      const arrived = await sendTo(deviceKey(id, device.endpoint), { title: 'Alerts are working', body: 'This is what they look like. Tap to open the app.', open: 'today', tag: 'test' });
      insist(arrived, 'This phone has turned alerts off. Turn them off and on again here.', 410);
    }
    return { devices: devices.length };
  }

  async function remove({ id, endpoint }) {
    insist(isId(id), 'That id is not valid.');
    if (endpoint) {
      insist(isText(endpoint, 1000), 'That device address is not valid.');
      await store.delete(deviceKey(id, endpoint));
      if ((await keysUnder(`device/${id}/`)).length) return {};
    }
    await forget(id);
    return {};
  }

  async function answer(req) {
    const origin = req.headers.get('origin');
    insist(!origin || origin === new URL(req.url).origin, 'Only the app itself can use this.', 403);
    if (req.method === 'GET') return { key: (await vapid()).publicKey };
    insist(['POST', 'DELETE'].includes(req.method), 'Not supported.', 405);
    const text = await req.text();
    insist(text.length <= MOST.body, 'That list of alerts is too long.', 413);
    let content = null;
    try { content = JSON.parse(text); } catch { /* refused below */ }
    insist(content && typeof content === 'object', 'That request is not valid.');
    return req.method === 'POST' ? save(content) : remove(content);
  }

  async function handle(req) {
    const reply = (body, status) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
    try {
      return reply(await answer(req), 200);
    } catch (e) {
      if (e instanceof Refused) return reply({ error: e.message }, e.status);
      console.error('Alerts request failed', e);
      return reply({ error: 'The alerts server had a problem. Try again in a minute.' }, 500);
    }
  }

  async function sendFor(id) {
    const outbox = await read(`outbox/${id}`), time = now();
    if (!outbox) return 0;
    if (outbox.savedAt < time - FORGET_AFTER) { await forget(id); return 0; }
    const ready = outbox.items.filter(item => item.at <= time && item.at > time - LATE);
    if (!ready.length) return 0;
    const sent = await read(`sent/${id}`) || [], due = ready.filter(item => !sent.includes(item.id));
    if (!due.length) return 0;
    // Written down first: if something fails halfway, a missed alert beats the same one
    // every ten minutes
    await store.setJSON(`sent/${id}`, [...sent, ...due.map(item => item.id)].slice(-KEEP_SENT));
    const devices = await keysUnder(`device/${id}/`);
    const results = await Promise.allSettled(devices.flatMap(key => due.map(item => sendTo(key, message(item)))));
    for (const r of results) if (r.status === 'rejected') console.error('An alert was not delivered', r.reason?.statusCode || r.reason?.message);
    return results.filter(r => r.value).length;
  }

  async function sendDue() {
    const ids = (await keysUnder('outbox/')).map(key => key.slice('outbox/'.length));
    const results = await Promise.allSettled(ids.map(sendFor));
    for (const r of results) if (r.status === 'rejected') console.error('Alerts were not sent', r.reason);
    return results.reduce((sum, r) => sum + (r.value || 0), 0);
  }

  return { handle, sendDue };
}
