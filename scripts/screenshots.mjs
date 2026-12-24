// Takes the README's screenshots from made-up data: `npm run screenshots`
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { startBrowser } from '../tests/browser/open-app.mjs';
import { sampleData, TODAY } from '../tests/browser/sample-data.mjs';

const OUT = fileURLToPath(new URL('../docs/images/', import.meta.url));
const PHONE = { width: 390, height: 844 };

function fullDay() {
  const data = { ...sampleData(), introSeen: true };
  data.blockDone[TODAY] = ['MT — Sparring/Clinch'];
  data.habits[TODAY] = { teethAM: true, teethPM: true, creatine: true };
  data.food.unshift({ date: TODAY, name: 'Oats and whey', kcal: 2480, protein: 151 });
  return data;
}

const browser = await startBrowser();
const shoot = async act => {
  const { page, tab } = await browser.open({ data: fullDay(), viewport: PHONE, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await act({ page, tab });
  await page.clock.runFor(500);
  return (await page.screenshot()).toString('base64');
};

const phones = await Promise.all([
  shoot(() => {}),
  shoot(({ tab }) => tab('progress')),
  shoot(async ({ page, tab }) => { await tab('russian'); await page.click('button[data-action=flip]'); }),
]);

const { page: sheet } = await browser.open({ viewport: { width: 1280, height: 924 }, deviceScaleFactor: 1.5 });
await sheet.goto('about:blank');
await sheet.setContent(`<style>
  body { margin: 0; height: 924px; display: flex; gap: 32px; align-items: center; justify-content: center; background: #fffbef; }
  img { width: ${PHONE.width}px; border-radius: 32px; }
</style>${phones.map(src => `<img src="data:image/png;base64,${src}">`).join('')}`);
await mkdir(OUT, { recursive: true });
await writeFile(OUT + 'screens.png', await sheet.screenshot());
await browser.close();
console.log('Saved docs/images/screens.png');
