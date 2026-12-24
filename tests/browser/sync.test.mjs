import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser } from './open-app.mjs';
import { fakeFirestore } from './fake-firestore.mjs';
import { sampleData, TODAY } from './sample-data.mjs';

let browser;
before(async () => { browser = await startBrowser(); });
afterEach(() => browser.closePages()); // or their timers slow the next test down
after(() => browser.close());

const CONFIG = "const firebaseConfig = { apiKey: 'web-key', projectId: 'demo', };";
const signedIn = { firebaseConfig: { apiKey: 'web-key', projectId: 'demo' }, _auth: { email: 'me@example.com', uid: 'uid1', refreshToken: 'refresh' } };

const device = (cloud, data) => browser.open({ data: { introSeen: true, ...data }, prepare: cloud.attach });
const synced = page => page.waitForFunction(() => /^Synced/.test(document.getElementById('syncStatus')?.textContent));
async function syncNow({ page, tab }) {
  await tab('more');
  await page.click('[data-action=sync-now]');
  await synced(page);
}
async function addMeal({ page, tab }, name) {
  await tab('today');
  await page.click('#view-today .button[data-action=log-food]');
  await page.fill('#foodForm [name=name]', name);
  await page.fill('#foodForm [name=kcal]', '400');
  await page.click('#foodForm button:not([type])');
}

test('a phone and a laptop share everything except the sign-in', async () => {
  const cloud = fakeFirestore();
  const phone = await device(cloud, sampleData());
  await phone.tab('more');
  await phone.page.click('#view-more summary >> text=Set up sync');
  await phone.page.fill('[name=config]', CONFIG); // pasted exactly as Firebase shows it
  await phone.page.click('[data-submit=firebase] button');
  await phone.page.fill('[name=email]', 'me@example.com');
  await phone.page.fill('[name=password]', 'wrong');
  await phone.page.click('[data-submit=sign-in] button');
  await phone.page.waitForFunction(() => /Wrong email or password/.test(document.getElementById('toast').textContent));
  await phone.page.fill('[name=password]', 'right');
  await phone.page.click('[data-submit=sign-in] button');
  await synced(phone.page);
  assert.equal(cloud.main().lifts.length, sampleData().lifts.length);
  assert.doesNotMatch(JSON.stringify([...cloud.docs]), /refresh|web-key/);
  assert.doesNotMatch(JSON.stringify(cloud.main()), /data:image/); // photos are their own documents
  assert.ok(cloud.docs.get('users/andrew/photos/p1').fields.src.stringValue.startsWith('data:image'));

  const laptop = await device(cloud, signedIn);
  await laptop.page.waitForFunction(() => /Updated from your other device/.test(document.getElementById('toast').textContent));
  assert.deepEqual((await laptop.saved()).lifts, (await phone.saved()).lifts);
  await laptop.tab('progress');
  await laptop.page.waitForFunction(() => document.querySelector('img[data-photo]')?.naturalWidth > 0);
});

test('meals logged on both without signal are both kept, and a delete carries across', async () => {
  const cloud = fakeFirestore();
  const phone = await device(cloud, { ...sampleData(), ...signedIn });
  await syncNow(phone);
  const laptop = await device(cloud, signedIn);
  await syncNow(laptop);

  cloud.online = false;
  await addMeal(phone, 'Phone meal');
  await addMeal(laptop, 'Laptop meal');
  await phone.page.click('.habit[data-key=creatine]');
  await phone.tab('progress');
  await phone.page.click('[data-log=weights]');
  await phone.page.click('[data-action=delete-entry] >> nth=0');
  cloud.online = true;
  await syncNow(phone);
  await syncNow(laptop);
  await syncNow(phone);

  const [a, b] = [await phone.saved(), await laptop.saved()];
  for (const saved of [a, b]) {
    const meals = saved.food.filter(m => m.date === TODAY).map(m => m.name).sort();
    assert.deepEqual(meals, ['Laptop meal', 'Phone meal']);
    assert.equal(saved.weights.length, sampleData().weights.length - 1);
    assert.equal(saved.habits[TODAY].creatine, true);
  }
});

test('if the other device writes at the same moment, it tries again and keeps both', async () => {
  const cloud = fakeFirestore();
  const phone = await device(cloud, { ...sampleData(), ...signedIn });
  await syncNow(phone);
  cloud.beforeWrite = () => cloud.write(main => main.food.unshift({ date: TODAY, name: 'From the laptop', kcal: 1, protein: 1 }));
  await addMeal(phone, 'From the phone');
  await syncNow(phone);
  assert.deepEqual(cloud.main().food.slice(0, 2).map(m => m.name).sort(), ['From the laptop', 'From the phone']);
});

test('signed out with locked rules, it asks you to sign in and keeps logging locally', async () => {
  const cloud = fakeFirestore();
  const phone = await device(cloud, { ...sampleData(), firebaseConfig: signedIn.firebaseConfig });
  await phone.page.click('.habit[data-key=creatine]');
  assert.equal((await phone.saved()).habits[TODAY].creatine, true);
  await phone.tab('more');
  await phone.page.waitForSelector('[data-submit=sign-in]');
  assert.equal(cloud.docs.size, 0);
});
