import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_DIR } from '../../scripts/files.mjs';
import { startBrowser } from './open-app.mjs';
import { sampleData, TODAY } from './sample-data.mjs';

// A copy, so a "new version" can be released without touching the real files
let folder, browser;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'fight-camp-'));
  await cp(APP_DIR, folder, { recursive: true });
  browser = await startBrowser(folder);
});
after(async () => { await browser.close(); await rm(folder, { recursive: true }); });

const ready = page => page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(done => {
  const wait = () => (navigator.serviceWorker.controller ? done() : navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
  wait();
})));

test('opens and logs with no signal, then offers a new version when there is one', async () => {
  const { page, context, saved, problems } = await browser.open({ data: { ...sampleData(), introSeen: true }, serviceWorkers: 'allow' });
  await ready(page);

  await context.setOffline(true);
  await page.reload();
  await page.click('.habit[data-key=creatine]');
  assert.equal((await saved()).habits[TODAY].creatine, true);
  assert.ok(await page.evaluate(() => document.fonts.load('600 20px Kanit').then(f => f.length > 0)));
  assert.deepEqual(problems, []);
  await context.setOffline(false);

  assert.equal(await page.isVisible('#updateBar'), false);
  const edit = async (file, from, to) => {
    const text = await readFile(join(folder, file), 'utf8');
    assert.ok(text.includes(from), `${file} has ${from}`);
    await writeFile(join(folder, file), text.replace(from, to));
  };
  await edit('index.html', '<title>Fight Camp</title>', '<title>Fight Camp, newer</title>');
  await edit('sw.js', "const VERSION = '", "const VERSION = 'new-");
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
  await page.waitForSelector('#updateBar', { state: 'visible' });
  assert.equal(await page.title(), 'Fight Camp'); // nothing changes under you until you say so
  await Promise.all([page.waitForEvent('load'), page.click('#updateBar button')]);
  assert.equal(await page.title(), 'Fight Camp, newer');
  assert.equal((await saved()).habits[TODAY].creatine, true);
  assert.equal((await page.evaluate(() => caches.keys())).length, 1);
});
