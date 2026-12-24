// Every screen and sheet, at three widths: nothing hangs off the side, and axe finds no
// accessibility problems (contrast, names, roles)
import test, { before, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowser } from './open-app.mjs';
import { sampleData } from './sample-data.mjs';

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
  test(`${width} px wide`, async () => {
    const { page, tab } = await browser.open({ data: sampleData(), viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    await page.evaluate(axe);
    for (const name of ['today', 'progress', 'russian', 'more']) {
      await tab(name);
      await page.evaluate(view => document.querySelectorAll(`#view-${view} details`).forEach(d => { d.open = true; }), name);
      await check(page, name);
    }
    await tab('russian');
    for (const section of ['alphabet', 'chat']) { await page.click(`[data-section=${section}]`); await check(page, section); }
    for (const name of ['log', 'weight', 'lift', 'mt', 'cardio', 'food', 'date']) {
      await page.evaluate(id => document.getElementById(id).showModal(), `dialog-${name}`);
      await check(page, `${name} sheet`);
      await page.evaluate(id => document.getElementById(id).close(), `dialog-${name}`);
    }
    await tab('today');
    await page.click('.day--today');
    await check(page, 'day sheet');
  });
}
