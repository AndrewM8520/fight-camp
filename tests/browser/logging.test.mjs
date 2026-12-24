import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowser } from './open-app.mjs';
import { sampleData, TODAY } from './sample-data.mjs';

let browser;
before(async () => { browser = await startBrowser(); });
afterEach(() => browser.closePages()); // or their timers slow the next test down
after(() => browser.close());

const start = extra => browser.open({ data: { ...sampleData(), introSeen: true, ...extra } });
const jsonFile = content => ({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });

test('marking training done opens the flower, says what it earned and can be undone', async () => {
  const { page, saved } = await start();
  assert.equal(await page.locator('.day--today.day--bud').count(), 1);
  await page.click('[data-action=block]');
  assert.equal(await page.locator('.day--today.day--open').count(), 1);
  assert.match(await page.textContent('#toast'), /done\. Today's flower is open\. \+30 points/);
  assert.deepEqual((await saved()).blockDone[TODAY], ['MT — Sparring/Clinch']);
  await page.click('#toast [data-action=undo]');
  assert.equal(await page.locator('.day--today.day--bud').count(), 1);
  assert.deepEqual((await saved()).blockDone[TODAY], []);
});

test('training, a meal and habits make a full bloom', async () => {
  const { page } = await start();
  await page.click('[data-action=block]');
  await page.click('#view-today [data-action=log-food]');
  await page.click('#usualMealsList .chip >> nth=0');
  await page.click('#foodForm button:not([type])');
  for (const key of ['teethAM', 'teethPM', 'creatine']) await page.click(`#view-today .habit[data-key=${key}]`);
  assert.equal(await page.locator('.day--today.day--full').count(), 1);
  assert.match(await page.textContent('.hero-text'), /Full bloom/);
  assert.match(await page.textContent('#toast'), /Full bloom\. \+25 points/);
});

test('habits and flowers work from the keyboard', async () => {
  const { page, saved } = await start();
  await page.focus('.habit[data-key=teethAM]');
  await page.keyboard.press('Space');
  assert.equal((await saved()).habits[TODAY].teethAM, true);
  await page.focus('.day--today');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dialog-day[open]').count(), 1);
});

test('a new best lift is a PR, and fills in the block it was opened from', async () => {
  const { page, saved, tab } = await start();
  await page.click('.day[data-iso="2026-11-17"]');
  await page.click('#dayBody [data-action=log-block]');
  assert.equal(await page.inputValue('#liftExercise'), 'Bench press');
  assert.match(await page.textContent('#liftHint'), /best is 55 kg/);
  await page.fill('#liftWeight', '57.5');
  await page.click('#liftForm button:not([type])');
  assert.match(await page.textContent('#dialog-moment'), /New PR.*up 2\.5 kg/s);
  const lift = (await saved()).lifts[0];
  assert.deepEqual(lift, { exercise: 'Bench press', weight: 57.5, date: '2026-11-17', block: 'Upper A', isPR: true });
  await page.click('#dialog-moment button');
  await page.click('#dialog-day [data-action=close]');
  await tab('progress');
  assert.match(await page.textContent('#view-progress'), /57\.5 of 60 kg/);
});

test('deleting a log can be undone', async () => {
  const { page, saved, tab } = await start();
  const before = (await saved()).lifts;
  await tab('progress');
  await page.click('[data-action=delete-entry] >> nth=0');
  assert.equal((await saved()).lifts.length, before.length - 1);
  await page.click('#toast [data-action=undo]');
  assert.deepEqual(new Set((await saved()).lifts.map(l => JSON.stringify(l))), new Set(before.map(l => JSON.stringify(l))));
});

test('a meal named like markup is shown as text', async () => {
  const { page, tab, problems } = await start({ food: [{ date: TODAY, name: '<img src=x onerror=alert(1)>', kcal: 1, protein: 1 }] });
  await tab('progress');
  await page.click('[data-log=food]');
  assert.match(await page.textContent('#view-progress .rows'), /<img src=x/);
  assert.equal(await page.locator('.rows img').count(), 0);
  assert.deepEqual(problems, []);
});

test('a meal estimate asks Claude and fills in the form', async () => {
  let sent;
  const { page } = await browser.open({
    data: { ...sampleData(), introSeen: true, anthropicKey: 'sk-ant-made-up' },
    prepare: context => context.route('https://api.anthropic.com/**', route => {
      sent = { key: route.request().headers()['x-api-key'], ...route.request().postDataJSON() };
      return route.fulfill({ json: { content: [{ type: 'text', text: '{"status":"ready","name":"Chicken + rice","kcal":610,"protein":52,"breakdown":"Chicken 250, rice 360"}' }] } });
    }),
  });
  await page.click('#view-today [data-action=log-food]');
  await page.fill('#mealDescription', 'big bowl of chicken and rice');
  await page.click('#mealEstimate');
  await page.waitForFunction(() => document.getElementById('mealKcal').value === '610');
  assert.equal(await page.inputValue('#mealName'), 'Chicken + rice');
  assert.equal(sent.key, 'sk-ant-made-up');
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'big bowl of chicken and rice' }]);
});

const SECRETS = {
  firebaseConfig: null, _auth: { email: 'me@example.com', refreshToken: 'refresh-secret' }, anthropicKey: 'sk-ant-made-up',
};

test('a backup has the logs and photos but no sign-in or key, and restoring keeps this device signed in', async () => {
  const { page, saved, tab } = await start(SECRETS);
  await tab('more');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export]')]);
  const text = await readFile(await download.path(), 'utf8'), backup = JSON.parse(text);
  assert.doesNotMatch(text, /refresh-secret|sk-ant|me@example/);
  assert.equal(backup.lifts.length, sampleData().lifts.length);
  assert.match(backup.photos[0].src, /^data:image/);

  await page.setInputFiles('#importInput', jsonFile({ ...backup, weights: [{ kg: 70, date: TODAY }], _auth: { refreshToken: 'from-the-file' } }));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('andrew_fitcamp_v1')).weights.length === 1);
  const now = await saved();
  assert.equal(now._auth.refreshToken, 'refresh-secret');
  assert.equal(now.anthropicKey, 'sk-ant-made-up');
});

test('importing week notes changes nothing else, and a wrong file is refused', async () => {
  const { page, saved, tab } = await start();
  const before = await saved();
  await tab('more');
  await page.setInputFiles('#importInput', jsonFile({ hello: 1 }));
  await page.waitForFunction(() => /isn't a Fight Camp backup/.test(document.getElementById('toast').textContent));
  await page.setInputFiles('#importInput', jsonFile({ planNotes: { 'Upper A': 'Garage, 6 am' } }));
  await page.waitForFunction(() => /Garage/.test(document.querySelector('[data-submit=week-notes]').elements['Upper A'].value));
  assert.deepEqual({ ...await saved(), planNotes: null, photos: null }, { ...before, planNotes: null, photos: null });
});

test('Russian: a graded card earns XP and moves on', async () => {
  const { page, saved, tab } = await start();
  await tab('russian');
  const first = await page.textContent('.flash-front');
  await page.click('button[data-action=flip]');
  await page.click('[data-grade=good]');
  assert.notEqual(await page.textContent('.flash-front'), first);
  assert.equal((await saved()).ruStats.xp[TODAY], 2);
  assert.equal((await saved()).ruStats.streak, 7);
});

test('a new day while the app is open starts a new flower', async () => {
  const { page, tab } = await start();
  await page.click('[data-action=block]');
  await page.clock.setSystemTime(new Date('2026-11-20T08:00:00+11:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await tab('today');
  assert.equal(await page.textContent('.hero h1'), 'Friday');
  assert.equal(await page.locator('.day--today.day--bud').count(), 1);
});
