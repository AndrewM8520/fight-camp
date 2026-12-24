// Starts the app in the Chrome that's already installed, on a fixed day, with saved data
import { chromium } from 'playwright-core';
import { serve } from '../../scripts/serve.mjs';
import { TODAY } from './sample-data.mjs';

const KEY = 'andrew_fitcamp_v1';

export async function startBrowser(folder) {
  const [server, browser] = await Promise.all([serve(0, folder), chromium.launch({ channel: 'chrome' })]);
  return {
    url: server.url,
    closePages: () => Promise.all(browser.contexts().map(c => c.close())),
    close: async () => { await browser.close(); server.close(); },
    // data: an object to start from, or a string to store exactly as it is
    async open({ data = null, day = TODAY, time = '17:30', viewport = { width: 390, height: 844 }, serviceWorkers = 'block', prepare, ...options } = {}) {
      const context = await browser.newContext({ viewport, timezoneId: 'Australia/Sydney', locale: 'en-AU', serviceWorkers, ...options });
      context.setDefaultTimeout(8000);
      await prepare?.(context);
      const page = await context.newPage();
      const problems = [];
      page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
      page.on('pageerror', e => problems.push(String(e)));
      page.on('dialog', d => d.accept());
      await page.clock.install({ time: new Date(`${day}T${time}:00+11:00`) });
      if (data) {
        await page.addInitScript(([key, d]) => { localStorage.getItem(key) ?? localStorage.setItem(key, d); },
          [KEY, typeof data === 'string' ? data : JSON.stringify(data)]);
      }
      await page.goto(server.url);
      await page.waitForSelector('.garland');
      return {
        page, context, problems,
        saved: () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY),
        tab: name => page.click(`.tabs [data-view=${name}]`),
      };
    },
  };
}
