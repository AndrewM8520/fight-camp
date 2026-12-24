import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowser } from './open-app.mjs';
import { sampleData, recentData, TODAY } from './sample-data.mjs';

let browser;
before(async () => { browser = await startBrowser(); });
afterEach(() => browser.closePages()); // or their timers slow the next test down
after(() => browser.close());

const start = extra => browser.open({ data: { ...sampleData(), introSeen: true, ...extra } });
const startRecent = extra => browser.open({ data: { ...recentData(), ...extra } });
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
  await page.click('#foodForm [data-action=often] >> nth=0');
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

test('a gym session logs the reps and weight of every set, and a new best is a PR', async () => {
  const { page, saved, tab } = await startRecent();
  await page.click('.day[data-iso="2026-11-19"]');
  await page.click('#dialog-day [data-action=close]');
  await page.click('[data-action=open-log]');
  await page.click('#logMenu [data-kind=lift]');
  await page.selectOption('[data-change=gym-block]', 'Upper A');
  const bench = page.locator('.exercise').first(), kg = bench.locator('input[name=kg]'), reps = bench.locator('input[name=reps]');
  assert.match(await bench.textContent(), /Bench press.*Last time, 17 Nov: 58\.75 kg × 8, 8, 8/s);
  await bench.locator('.set-tick').nth(0).click(); // the same as last time
  assert.equal(await kg.nth(0).inputValue(), '58.75');
  await kg.nth(1).fill('61.25');
  await reps.nth(1).fill('5');
  await page.click('#gymForm button:not([type])');
  assert.match(await page.textContent('#dialog-moment'), /60 kg bench.*That was the goal/s);
  const [lift, before] = (await saved()).lifts;
  assert.deepEqual(lift, { exercise: 'Bench press', weight: 61.25, date: TODAY, block: 'Upper A', isPR: true, sets: [{ kg: 58.75, reps: 8 }, { kg: 61.25, reps: 5 }] });
  assert.equal(before.date, '2026-11-17'); // exercises with nothing filled in aren't logged
  await page.click('#dialog-moment button');
  await tab('progress');
  const newest = await page.textContent('#view-progress [data-action=edit-lift] >> nth=0');
  assert.match(newest, /58\.75 kg × 8, then 61\.25 kg × 5/);
  assert.match(await page.textContent('#view-progress .change >> nth=0'), /\+2\.5 kg/);
});

test('a half-finished gym session is still there after the app closes', async () => {
  const { page } = await startRecent();
  const openGym = async () => { await page.click('[data-action=open-log]'); await page.click('#logMenu [data-kind=lift]'); };
  await openGym();
  await page.selectOption('[data-change=gym-block]', 'Lower');
  await page.fill('.exercise input[name=reps] >> nth=0', '7');
  await page.reload();
  await openGym();
  assert.equal(await page.inputValue('[data-change=gym-block]'), 'Lower');
  assert.equal(await page.inputValue('.exercise input[name=reps] >> nth=0'), '7');
});

test('a gym session can be changed later, and undoing puts it back exactly', async () => {
  const { page, saved, tab } = await startRecent();
  const before = (await saved()).lifts;
  await tab('progress');
  await page.click('[data-action=edit-entry] >> nth=0');
  assert.equal(await page.textContent('#gymTitle'), 'Edit gym session');
  await page.fill('.exercise input[name=reps] >> nth=2', '10');
  await page.click('#gymForm button:not([type])');
  const after = (await saved()).lifts;
  assert.equal(after.length, before.length);
  assert.deepEqual(after.find(l => l.exercise === 'Bench press').sets.map(x => x.reps), [8, 8, 10]);
  await page.click('#toast [data-action=undo]');
  assert.deepEqual((await saved()).lifts.map(l => JSON.stringify(l)).sort(), before.map(l => JSON.stringify(l)).sort());
});

test('an old lift that only has a top weight can still be edited without losing it', async () => {
  const { page, saved } = await start();
  await page.click('.day[data-iso="2026-11-17"]');
  await page.click('#dayBody [data-action=log-block]');
  assert.equal(await page.inputValue('.exercise input[name=kg] >> nth=0'), '55');
  await page.fill('.exercise input[name=kg] >> nth=0', '56');
  await page.click('#gymForm button:not([type])');
  const lift = (await saved()).lifts[0];
  assert.deepEqual([lift.exercise, lift.weight, lift.date, lift.block], ['Bench press', 56, '2026-11-17', 'Upper A']);
});

test('meal prep: split a batch once, then log portions with a tap until they run out', async () => {
  const { page, saved } = await start({ meals: [] });
  await page.click('#view-today .button[data-action=log-food]');
  await page.click('[data-action=meal-prep]');
  await page.fill('#mealForm [name=name]', 'Work lunch');
  await page.fill('#mealForm [name=portions]', '2');
  for (const [k, v] of [['kcal', 1300], ['protein', 96], ['carbs', 140]]) await page.fill(`#mealForm [name=${k}]`, String(v));
  assert.equal(await page.textContent('#perPortion'), 'Each portion: 650 kcal, 48 g protein, 70 g carbs.');
  await page.click('#mealForm button:not([type])');
  const [meal] = (await saved()).meals;
  assert.deepEqual({ ...meal, id: '' }, { id: '', name: 'Work lunch', kcal: 650, protein: 48, carbs: 70, left: 2, batch: 2 });

  await page.click('#view-today [data-action=eat]');
  assert.match(await page.textContent('#toast'), /Work lunch logged, 1 left/);
  await page.click('#view-today .button[data-action=log-food]');
  await page.click('.saved [data-portion="0.5"]');
  let now = await saved();
  assert.equal(now.meals[0].left, 0.5);
  assert.deepEqual(now.food.slice(0, 2).map(m => m.kcal), [325, 650]);
  await page.click('#toast [data-action=undo]');
  await page.click('#view-today [data-action=eat]');
  now = await saved();
  assert.equal(now.meals[0].left, 0);
  assert.match(await page.textContent('#view-today .chip--out'), /none left/);
  await page.click('#view-today .chip--out');
  await page.click('[data-action=cook-again]');
  assert.equal((await saved()).meals[0].left, 2);
});

test('a meal logged by mistake can be changed or deleted from Today, and the portion goes back', async () => {
  const { page, saved } = await startRecent();
  await page.click('#view-today [data-action=eat][data-id=m1]');
  assert.equal((await saved()).meals[0].left, 2);
  await page.click('#view-today [data-action=delete-eaten][aria-label="Delete Work lunch"]');
  assert.equal((await saved()).meals[0].left, 3);
  await page.click('#view-today [data-action=edit-eaten]');
  await page.fill('#foodForm [name=kcal]', '600');
  await page.fill('#foodForm [name=fat]', '');
  await page.click('#foodForm button:not([type])');
  assert.deepEqual((await saved()).food[0], { date: TODAY, name: 'Oats and whey', kcal: 600, protein: 38, carbs: 62, mealId: 'm2', portion: 1 });
});

test('weigh-ins, Muay Thai and cardio open filled in when you tap them', async () => {
  const { page, saved, tab } = await start();
  const change = async (log, field, value, form) => {
    await page.click(`[data-log=${log}]`);
    await page.click('[data-action=edit-entry] >> nth=0');
    assert.notEqual(await page.inputValue(field), '');
    await page.fill(field, value);
    await page.click(`${form} button:not([type])`);
  };
  const before = await saved();
  await tab('progress');
  await change('weights', '#weightKg', '74.4', '#weightForm');
  await change('mt', '#mtDuration', '95', '#mtForm');
  await change('cardio', '#cardioDuration', '23.5', '#cardioForm');
  const now = await saved();
  assert.deepEqual(now.weights.at(-1), { ...before.weights.at(-1), kg: 74.4 });
  assert.equal(now.mt.length, before.mt.length);
  const same = s => ({ ...s, type: '', duration: 0, components: s.components.toSorted() });
  assert.equal(now.mt[0].duration, 95);
  assert.deepEqual(same(now.mt[0]), same(before.mt[0]));
  assert.deepEqual(now.cardio[0], { ...before.cardio[0], duration: 23.5 });
});

test('the morning check-in saves sleep, how you feel and what is sore', async () => {
  const { page, saved } = await browser.open({ data: { ...sampleData(), introSeen: true }, time: '07:30' });
  await page.click('#view-today .checkin--empty');
  await page.click('[data-action=sleep][data-step="-1"]');
  await page.click('#checkinForm .chip >> text=Rough');
  await page.click('#checkinForm .chip >> text=Shins');
  await page.click('#checkinForm .chip >> text=Neck');
  await page.click('#checkinForm button:not([type])');
  assert.deepEqual((await saved()).checkins, { [TODAY]: { sleep: 7, feel: 2, sore: ['Neck', 'Shins'] } });
  assert.match(await page.textContent('#view-today .checkin'), /7 h sleep, feeling rough, sore neck and shins.*Go easy/);
  assert.equal(await page.locator('.day--today.day--bud').count(), 1); // it earns points but doesn't open the flower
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
  assert.match(await page.textContent('#view-progress [data-log=food][data-index]'), /<img src=x/);
  assert.equal(await page.locator('.rows img').count(), 0);
  assert.deepEqual(problems, []);
});

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==', 'base64');
const withClaude = replies => {
  const sent = [];
  return { sent, options: {
    data: { ...sampleData(), introSeen: true, anthropicKey: 'sk-ant-made-up' },
    prepare: context => context.route('https://api.anthropic.com/**', route => {
      sent.push({ key: route.request().headers()['x-api-key'], ...route.request().postDataJSON() });
      return route.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(replies[sent.length - 1]) }] } });
    }),
  } };
};
const ESTIMATE = { status: 'ready', question: '', name: 'Chicken and rice', kcal: 610, protein: 52, carbs: 61, fat: 15, breakdown: 'Chicken 250, rice 360.' };

test('a photo of a meal is estimated and fills in the form', async () => {
  const { sent, options } = withClaude([ESTIMATE]), { page } = await browser.open(options);
  await page.click('#view-today .button[data-action=log-food]');
  await page.setInputFiles('#foodForm input[type=file]', { name: 'lunch.png', mimeType: 'image/png', buffer: PIXEL });
  await page.waitForFunction(() => document.getElementById('foodForm').elements.kcal.value === '610');
  assert.deepEqual(await page.evaluate(() => ['name', 'protein', 'carbs', 'fat'].map(k => document.getElementById('foodForm').elements[k].value)), ['Chicken and rice', '52', '61', '15']);
  assert.equal(sent[0].key, 'sk-ant-made-up');
  assert.equal(sent[0].messages[0].content[0].source.media_type, 'image/jpeg');
  assert.equal(sent[0].output_config.format.type, 'json_schema');
});

test('Claude can ask one thing first, and a batch is estimated whole', async () => {
  const { sent, options } = withClaude([{ ...ESTIMATE, status: 'question', question: 'How much oil?', kcal: 0 }, { ...ESTIMATE, kcal: 3000 }]);
  const { page } = await browser.open(options);
  await page.click('#view-today .button[data-action=log-food]');
  await page.click('[data-action=meal-prep]');
  await page.fill('#mealForm [name=description]', '1 kg chicken, 500 g rice');
  await page.click('#mealForm [data-action=meal-estimate]');
  await page.fill('#mealForm .message input', 'Two tablespoons');
  await page.click('#mealForm [data-action=meal-answer]');
  await page.waitForFunction(() => /600 kcal/.test(document.getElementById('perPortion').textContent));
  assert.match(sent[0].system, /WHOLE batch/);
  assert.deepEqual(sent[1].messages.map(m => m.role), ['user', 'assistant', 'user']);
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

test('Russian: a graded card counts towards the day and moves on', async () => {
  const { page, saved, tab } = await start();
  await tab('practice');
  await page.click('[data-side=russian]');
  const first = await page.textContent('.flash-front');
  await page.click('button[data-action=flip]');
  await page.click('[data-grade=good]');
  assert.notEqual(await page.textContent('.flash-front'), first);
  assert.equal((await saved()).ruStats.xp[TODAY], 2);
  await tab('today');
  assert.equal(await page.locator('.day--today.day--open').count(), 1);
});

test('the round timer counts rounds and rest, and logs the session', async () => {
  const { page, saved, tab, problems } = await start();
  await tab('practice');
  await page.click('.chip >> text=Bag');
  await page.click('[data-action=open-timer]');
  const at = async () => [await page.getAttribute('#dialog-timer', 'data-phase'), await page.textContent('.timer-clock'), await page.textContent('.timer-round')];
  await page.clock.runFor(10_500);
  assert.deepEqual(await at(), ['work', '2:00', 'Round 1 of 6']);
  await page.clock.runFor(115_000);
  assert.equal((await at())[0], 'warning');
  await page.clock.runFor(10_000);
  assert.deepEqual((await at()).filter((_, i) => i !== 1), ['rest', 'Round 2 of 6 next']);
  await page.click('[data-action=timer-pause]');
  const paused = await at();
  await page.clock.runFor(30_000);
  assert.deepEqual(await at(), paused);
  await page.click('[data-action=timer-log]');
  assert.equal(await page.inputValue('#mtNotes'), '1 × 2:00 rounds');
  await page.click('#mtForm button:not([type])');
  assert.deepEqual((await saved()).mt[0].components, ['Bag work']);
  assert.deepEqual((await saved()).timer, { rounds: 6, work: 120, rest: 60 });
  assert.deepEqual(problems, []); // the bell included
});

test('technique notes can be added, searched and changed', async () => {
  const { page, saved, tab } = await startRecent();
  await tab('practice');
  await page.click('[data-action=new-technique]');
  await page.fill('#techniqueForm [name=name]', 'Low kick');
  await page.selectOption('#techniqueForm [name=tag]', 'Kicks');
  await page.fill('#techniqueForm [name=note]', 'Step out first.');
  await page.click('#techniqueForm button:not([type])');
  assert.equal((await saved()).techniques.length, 4);
  await page.fill('[data-input=find-technique]', 'step out');
  assert.equal(await page.locator('#notebook [data-action=edit-technique]').count(), 1);
  await page.click('#notebook [data-action=edit-technique]');
  await page.fill('#techniqueForm [name=note]', 'Step out wide first.');
  await page.click('#techniqueForm button:not([type])');
  assert.equal((await saved()).techniques[0].note, 'Step out wide first.');
  await page.fill('[data-input=find-technique]', 'teep');
  assert.match(await page.textContent('#notebook'), /From your class notes.*Teep and cross/s);
});

test('tapping an alert opens the right thing', async () => {
  const { page } = await startRecent();
  const home = page.url();
  await page.goto(home + '?open=checkin');
  assert.equal(await page.locator('#dialog-checkin[open]').count(), 1);
  assert.equal(page.url(), home); // so a refresh doesn't open it again
  await page.goto(home + '?open=recap');
  assert.match(await page.textContent('#dialog-moment'), /Your week.*sessions.*flowers/s);
  await page.goto(home + '?open=nonsense');
  assert.equal(await page.locator('dialog[open]').count(), 0);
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
