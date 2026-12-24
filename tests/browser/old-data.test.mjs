// The first version's saved data has to keep working: it's months of someone's logs
import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser } from './open-app.mjs';
import { sampleData, TODAY } from './sample-data.mjs';

let browser;
before(async () => { browser = await startBrowser(); });
afterEach(() => browser.closePages()); // or their timers slow the next test down
after(() => browser.close());

test('every screen draws from old data without an error', async () => {
  const { page, problems, tab } = await browser.open({ data: sampleData() });
  assert.match(await page.textContent('.panel--notice'), /91 flowers/);
  for (const name of ['progress', 'practice', 'more', 'today']) {
    await tab(name);
    assert.ok((await page.textContent(`#view-${name}`)).length > 200, name);
  }
  assert.deepEqual(problems, []);
});

test('saving keeps every old log, including things the app no longer shows', async () => {
  const before = sampleData();
  const { page, saved } = await browser.open({ data: before });
  await page.click('.habit[data-key=creatine]');
  const now = await saved();
  for (const key of ['weights', 'lifts', 'mt', 'cardio', 'food', 'studyTasks', 'assessments', 'roadmap', 'blockDone', 'ruStats']) assert.deepEqual(now[key], before[key], key);
  assert.deepEqual(now.habits, { ...before.habits, [TODAY]: { creatine: true } });
});

test('photos move out of the main data and still show', async () => {
  const { page, saved, tab } = await browser.open({ data: sampleData() });
  await page.waitForFunction(() => !localStorage.getItem('andrew_fitcamp_v1').includes('data:image'));
  assert.deepEqual((await saved()).photos.map(p => Object.keys(p)), [['id', 'date']]);
  await tab('progress');
  await page.waitForFunction(() => document.querySelector('img[data-photo]')?.naturalWidth > 0);
});

test('data that cannot be read is set aside, not overwritten', async () => {
  const { page, saved } = await browser.open({ data: '{"weights":[{"kg":7' });
  await page.click('.habit[data-key=creatine]');
  assert.equal(await page.evaluate(() => localStorage.getItem('andrew_fitcamp_v1_unreadable')), '{"weights":[{"kg":7');
  assert.equal((await saved()).habits[TODAY].creatine, true);
});

test('a profile saved before bench goals existed gets the default, and keeps the rest', async () => {
  const { page, saved } = await browser.open({ data: { ...sampleData(), introSeen: true, profile: { height: 165, goalWeight: 62 } } });
  await page.click('.habit[data-key=creatine]');
  assert.deepEqual((await saved()).profile, { height: 165, age: 20, goalWeight: 62, benchGoal: 60, sex: 'M' });
  assert.doesNotMatch(await page.textContent('#view-today'), /NaN|undefined/);
});

test('a brand new install starts empty and invites the first log', async () => {
  const { page, problems, tab } = await browser.open();
  assert.match(await page.textContent('.hero-text'), /Track one thing/);
  assert.equal(await page.locator('.panel--notice').count(), 0);
  await tab('progress');
  assert.match(await page.textContent('#view-progress'), /Two weigh-ins and your chart starts here/);
  assert.deepEqual(problems, []);
});
