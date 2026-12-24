// Every screen and sheet, at three widths: nothing hangs off the side, and axe finds no
// accessibility problems (contrast, names, roles)
import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowser } from './open-app.mjs';
import { recentData } from './sample-data.mjs';

let browser, axe;
before(async () => { [browser, axe] = await Promise.all([startBrowser(), readFile(new URL(import.meta.resolve('axe-core/axe.min.js')), 'utf8')]); });
afterEach(() => browser.closePages()); // or their timers slow the next test down
after(() => browser.close());

async function check(page, where) {
  await page.clock.runFor(1500); // let the animations finish, or axe reads half-faded colours
  const wide = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll('main *, dialog[open] *')]
      .filter(el => !el.closest('svg, .segments') && el.checkVisibility() && el.getBoundingClientRect().right > limit + 1)
      .map(el => el.outerHTML.slice(0, 90));
  });
  assert.deepEqual(wide, [], `${where}: too wide`);
  const problems = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }))
    .violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.html.slice(0, 120)).join(' | ')}`));
  assert.deepEqual(problems, [], where);
}

for (const width of [320, 390, 1280]) {
  const open = async () => {
    const app = await browser.open({ data: { ...recentData(), introSeen: false, anthropicKey: 'sk-ant-made-up' }, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    await app.page.evaluate(axe);
    return app;
  };

  test(`every screen, ${width} px wide`, async () => {
    const { page, tab } = await open();
    for (const name of ['today', 'progress', 'practice', 'more']) {
      await tab(name);
      await page.evaluate(view => document.querySelectorAll(`#view-${view} details`).forEach(d => { d.open = true; }), name);
      await check(page, name);
    }
    await tab('practice');
    await page.click('[data-side=russian]');
    for (const section of ['cards', 'alphabet', 'chat']) { await page.click(`[data-section=${section}]`); await check(page, section); }
  });

  test(`every sheet, ${width} px wide`, async () => {
    const { page, tab } = await open();
    const menu = async (item, name) => {
      await page.click('[data-action=open-log]');
      await page.click(`#logMenu button >> nth=${item}`);
      await check(page, `${name} sheet`);
    };
    await page.click('[data-action=open-log]');
    await check(page, 'log sheet');
    await page.click('#dialog-log [data-action=close]');
    for (const [item, name] of ['food', 'gym', 'mt', 'cardio', 'weight', 'checkin'].entries()) {
      await menu(item, name);
      if (name === 'food') { await page.click('[data-action=meal-prep]'); await check(page, 'meal prep sheet'); await page.click('#dialog-meal [data-action=close]'); } else await page.click(`#dialog-${name} [data-action=close]`);
    }
    await menu(7, 'technique');
    await page.click('#dialog-technique [data-action=close]');
    await menu(6, 'timer');
    for (const seconds of [12, 170, 15]) { await page.clock.runFor(seconds * 1000); await check(page, `timer, ${await page.getAttribute('#dialog-timer', 'data-phase')}`); }
    await page.click('[data-action=timer-pause]');
    await check(page, 'timer, paused');
    await page.click('#timerBody [data-action=close]');
    await tab('today');
    await page.click('.day--today');
    await check(page, 'day sheet');
  });
}
