// Phone alerts from end to end: the app and the server's own code, with only the phone's
// push service made up
import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser } from './open-app.mjs';
import { sampleData, TODAY } from './sample-data.mjs';
import { alertServer } from '../../netlify/alerts-core.mjs';
import { fakeBlobs } from '../unit/fake-blobs.mjs';

let browser;
before(async () => { browser = await startBrowser(); });
afterEach(() => browser.closePages());
after(() => browser.close());

const at = time => new Date(`${TODAY}T${time}:00+11:00`).getTime();

function fakeServer() {
  const { store, blobs } = fakeBlobs(), sent = [];
  let clock = at('17:30');
  const push = { makeKeys: () => ({ publicKey: 'BPublicKey', privateKey: 'private' }), send: async (_, device, message) => { sent.push({ to: device.endpoint, ...message }); } };
  const server = alertServer({ store, push, now: () => clock });
  const prepare = async context => {
    await context.route('**/api/alerts', async route => {
      const req = route.request();
      const res = await server.handle(new Request(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() || undefined }));
      await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    });
    await context.addInitScript(() => {
      let subscription = null;
      const pushManager = {
        getSubscription: async () => subscription,
        subscribe: async options => {
          const keys = { p256dh: 'B'.repeat(87), auth: 'c'.repeat(22) };
          subscription = { endpoint: 'https://web.push.apple.com/made-up', options, toJSON: () => ({ keys }), unsubscribe: async () => { subscription = null; } };
          return subscription;
        },
      };
      Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', { get: async () => ({ pushManager }) });
      Notification.requestPermission = async () => 'granted';
    });
  };
  const outbox = () => { const key = [...blobs.keys()].find(k => k.startsWith('outbox/')); return key && JSON.parse(blobs.get(key)).items.map(i => i.id); };
  return { prepare, outbox, sent, sendAt: time => { clock = at(time); return server.sendDue(); } };
}
const toastSays = (page, words) => page.waitForFunction(w => document.getElementById('toast').textContent.includes(w), words);

test('turning alerts on, testing them, and logging something in time to stop tonight\'s', async () => {
  const server = fakeServer(), tonight = `evening:${TODAY}`;
  const { page, tab, problems } = await browser.open({ data: { ...sampleData(), introSeen: true }, prepare: server.prepare });
  await tab('more');
  await page.click('[data-action=alerts-on]');
  await toastSays(page, 'Alerts are on');
  assert.ok(server.outbox().includes(tonight));
  assert.equal(server.outbox().filter(id => id.startsWith('morning')).length, 6); // this morning has passed

  await page.click('[data-action=alerts-test]');
  await toastSays(page, 'Sent');
  assert.equal(server.sent.pop().title, 'Alerts are working');

  await page.uncheck('[data-change=alert-on][data-kind=morning]');
  await tab('today');
  await page.click('.habit[data-key=creatine]');
  await page.clock.runFor(3500);
  await page.waitForTimeout(100);
  assert.equal(server.outbox().includes(tonight), false);
  assert.equal(server.outbox().some(id => id.startsWith('morning')), false);
  assert.equal(await server.sendAt('20:35'), 0);

  await tab('more');
  await page.click('[data-action=alerts-off]');
  await toastSays(page, 'Alerts are off');
  assert.equal(server.outbox(), undefined);
  assert.deepEqual(problems, []);
});

test('with nothing logged, the evening nudge is sent once', async () => {
  const server = fakeServer();
  const { page, tab } = await browser.open({ data: { ...sampleData(), introSeen: true }, prepare: server.prepare });
  await tab('more');
  await page.fill('[data-change=alert-time][data-kind=evening]', '21:15');
  await page.click('[data-action=alerts-on]');
  await toastSays(page, 'Alerts are on');
  assert.deepEqual([await server.sendAt('20:40'), await server.sendAt('21:20'), await server.sendAt('21:30')], [0, 1, 0]);
  assert.equal(server.sent[0].tag, 'evening');
});

test('a push shows a notification, and tapping it opens the check-in in the open app', async () => {
  const { page, context } = await browser.open({ data: { ...sampleData(), introSeen: true }, serviceWorkers: 'allow', permissions: ['notifications'] });
  const devtools = await context.newCDPSession(page);
  const registered = new Promise(done => devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0]) done(registrations[0].registrationId); }));
  await devtools.send('ServiceWorker.enable');
  const registrationId = await registered;
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const push = data => devtools.send('ServiceWorker.deliverPushMessage', { origin: browser.url.slice(0, -1), registrationId, data });
  // Headless Chrome accepts notifications but doesn't keep them, so note them on the way through
  const [worker] = context.serviceWorkers();
  await worker.evaluate(() => { self.shown = []; self.registration.showNotification = async (title, options) => { self.shown.push({ title, ...options }); }; });
  const shown = async count => {
    for (let tries = 0; tries < 200; tries++) { const all = await worker.evaluate(() => self.shown); if (all.length === count) return all; await page.waitForTimeout(20); }
    throw new Error("The notifications never showed");
  };
  await push(JSON.stringify({ title: 'Good morning', body: 'How did you sleep?', open: 'checkin', tag: 'morning' }));
  await push('not json'); // still has to show something
  const [morning, plain] = await shown(2);
  assert.deepEqual([morning.title, morning.body, morning.data.open], ['Good morning', 'How did you sleep?', 'checkin']);
  assert.deepEqual([plain.title, plain.data.open], ['Fight Camp', 'today']);
  await worker.evaluate(data => {
    const tap = Object.assign(new ExtendableEvent('notificationclick'), { notification: { data, close() {} } });
    self.dispatchEvent(tap);
  }, morning.data);
  await page.waitForSelector('#dialog-checkin[open]');
});
