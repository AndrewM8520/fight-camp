import test from 'node:test';
import assert from 'node:assert/strict';
import { alertServer } from '../../netlify/alerts-core.mjs';
import { fakeBlobs } from './fake-blobs.mjs';

const ID = 'a'.repeat(48), NOW = 1_800_000_000_000, MINUTE = 60_000, DAY = 1440 * MINUTE;
const phone = { endpoint: 'https://web.push.apple.com/phone', keys: { p256dh: 'B'.repeat(87), auth: 'c'.repeat(22) } };
const laptop = { ...phone, endpoint: 'https://fcm.googleapis.com/fcm/send/laptop' };
const item = (id, at = NOW) => ({ id, at, title: 'Good morning', body: 'How did you sleep?', open: 'checkin' });

// The push service only writes down what it was asked to send
function setUp() {
  const { blobs, store } = fakeBlobs(), sent = [], server = {};
  let clock = NOW, made = 0;
  const push = {
    makeKeys: () => ({ publicKey: `public${++made}`, privateKey: `private${made}` }),
    send: async (keys, device, message) => { if (server.fail) throw server.fail; sent.push({ to: device.endpoint, ...message, key: keys.publicKey }); },
  };
  const { handle, sendDue } = alertServer({ store, push, now: () => clock });
  const call = async (method, body, headers = {}) => {
    const res = await handle(new Request('https://camp.example/api/alerts', { method, headers, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }));
    return { status: res.status, ...await res.json() };
  };
  return Object.assign(server, { blobs, sent, call, sendDue, later: ms => { clock += ms; } });
}
const quiet = async work => { const { error } = console; console.error = () => {}; try { return await work(); } finally { console.error = error; } };

test('everyone gets the same public key, and the private one never leaves', async () => {
  const { call } = setUp();
  const [a, b] = await Promise.all([call('GET'), call('GET')]);
  assert.deepEqual(a, { status: 200, key: 'public1' });
  assert.deepEqual(b, a);
});

test('an alert goes to every device once, when its time comes', async () => {
  const { call, sendDue, sent, later } = setUp();
  const items = [item('morning:1', NOW + 5 * MINUTE), item('evening:1', NOW + 700 * MINUTE)];
  await call('POST', { id: ID, items, device: phone });
  assert.equal((await call('POST', { id: ID, items, device: laptop })).devices, 2);
  assert.equal(await sendDue(), 0);
  later(10 * MINUTE);
  assert.equal(await sendDue(), 2);
  assert.deepEqual(sent.map(s => s.to).sort(), [laptop.endpoint, phone.endpoint].sort());
  assert.deepEqual({ ...sent[0], to: '' }, { to: '', title: 'Good morning', body: 'How did you sleep?', open: 'checkin', tag: 'morning', key: 'public1' });
  later(10 * MINUTE);
  assert.equal(await sendDue(), 0);
});

test('something logged in time takes its alert off the list', async () => {
  const { call, sendDue, later } = setUp();
  await call('POST', { id: ID, items: [item('evening:1', NOW + 5 * MINUTE)], device: phone });
  await call('POST', { id: ID, items: [] }); // from the laptop, which has no alerts of its own
  later(10 * MINUTE);
  assert.equal(await sendDue(), 0);
});

test('an alert more than two hours late is dropped', async () => {
  const { call, sendDue, later } = setUp();
  await call('POST', { id: ID, items: [item('morning:1')], device: phone });
  later(121 * MINUTE);
  assert.equal(await sendDue(), 0);
});

test('a failed delivery is not repeated every ten minutes, and a dead address is forgotten', async () => {
  const server = setUp(), { call, sendDue, blobs, later } = server;
  await call('POST', { id: ID, items: [item('morning:1'), item('training:1', NOW + 10 * MINUTE)], device: phone });
  server.fail = Object.assign(new Error('busy'), { statusCode: 500 });
  assert.equal(await quiet(sendDue), 0);
  server.fail = null;
  assert.equal(await sendDue(), 0);
  server.fail = Object.assign(new Error('gone'), { statusCode: 410 });
  later(10 * MINUTE);
  assert.equal(await sendDue(), 0);
  assert.equal([...blobs.keys()].some(k => k.startsWith('device/')), false);
});

test('a test goes to the device that asked, and says so if the phone has alerts off', async () => {
  const server = setUp(), { call, sent } = server;
  await call('POST', { id: ID, items: [], device: laptop });
  await call('POST', { id: ID, items: [], device: phone, test: true });
  assert.deepEqual(sent.map(s => s.to), [phone.endpoint]);
  server.fail = Object.assign(new Error('gone'), { statusCode: 410 });
  const reply = await call('POST', { id: ID, items: [], device: phone, test: true });
  assert.equal(reply.status, 410);
  assert.match(reply.error, /off and on again/);
});

test('turning alerts off on the last device removes everything about you', async () => {
  const { call, blobs } = setUp();
  for (const device of [phone, laptop]) await call('POST', { id: ID, items: [item('morning:1')], device });
  await call('DELETE', { id: ID, endpoint: phone.endpoint });
  assert.equal(blobs.has(`outbox/${ID}`), true);
  await call('DELETE', { id: ID, endpoint: laptop.endpoint });
  assert.deepEqual([...blobs.keys()].filter(k => k !== 'keys/vapid'), []);
  // A laptop that keeps sending its list doesn't bring it back
  assert.deepEqual(await call('POST', { id: ID, items: [item('morning:1')] }), { status: 200, devices: 0 });
  assert.equal(blobs.has(`outbox/${ID}`), false);
});

test('a list nobody has updated for two weeks is deleted', async () => {
  const { call, sendDue, blobs, later } = setUp();
  await call('GET');
  await call('POST', { id: ID, items: [], device: phone });
  later(15 * DAY);
  await sendDue();
  assert.deepEqual([...blobs.keys()], ['keys/vapid']);
});

test('bad requests are refused and nothing is stored', async () => {
  const { call, blobs } = setUp();
  const good = { id: ID, items: [item('morning:1')], device: phone };
  const at = endpoint => ({ ...good, device: { ...phone, endpoint } });
  for (const [body, status] of [
    ['not json', 400], ['null', 400], [{ ...good, id: '../keys/vapid' }, 400], [{ ...good, items: [{ id: 'x' }] }, 400],
    [{ ...good, items: Array(41).fill(item('a')) }, 400], ['x'.repeat(33_000), 413],
    [at('https://evil.example/'), 400], [at('http://fcm.googleapis.com/x'), 400], [at('https://fcm.googleapis.com.evil.example/x'), 400],
    [at('https://fcm.googleapis.com:8443/x'), 400], [at('https://x@169.254.169.254/'), 400], [{ ...good, device: { endpoint: phone.endpoint } }, 400],
  ]) assert.equal((await call('POST', body)).status, status, JSON.stringify(body).slice(0, 90));
  assert.equal((await call('POST', good, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('PUT', good)).status, 405);
  assert.equal(blobs.size, 0);
  assert.equal((await call('POST', good, { Origin: 'https://camp.example' })).status, 200);
});

test('strangers can only fill so much of it, and you keep your place', async () => {
  const { call } = setUp();
  await call('POST', { id: ID, items: [], device: phone });
  for (let i = 0; i < 24; i++) assert.equal((await call('POST', { id: String(i).padStart(40, '0'), items: [], device: phone })).status, 200);
  assert.equal((await call('POST', { id: 'z'.repeat(40), items: [], device: phone })).status, 409);
  assert.equal((await call('POST', { id: ID, items: [item('morning:1')], device: phone })).status, 200);
});
