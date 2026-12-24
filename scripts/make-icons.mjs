// Draws the app icons from the same marigold the app uses. Needs Chrome installed.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { marigoldPaths } from '../app/js/ui/art.js';
import { APP_DIR } from './files.mjs';

const COLOURS = {
  'petal-outer': '#f28c00', 'petal-mid': '#ffb81c', 'petal-inner': '#ffd66b', 'petal-heart': '#fff0b8', 'petal-pink': '#ff6f91',
};
const paths = marigoldPaths({ full: true }).replace(/class="([\w-]+)"/g, (_, name) => `fill="${COLOURS[name]}"`);
const beads = Array.from({ length: 22 }, (_, i) => {
  const angle = i / 22 * 2 * Math.PI;
  return `<circle cx="${(256 + 206 * Math.cos(angle)).toFixed(1)}" cy="${(256 + 206 * Math.sin(angle)).toFixed(1)}" r="17" fill="#fffbef"/>`;
}).join('');
// scale shrinks the drawing for maskable icons, whose edges can be cut to any shape
const svg = (scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0f3d33"/><g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${beads}<g transform="translate(256 256) scale(3.35)">${paths}</g></g></svg>`;

writeFileSync(APP_DIR + 'icons/icon.svg', svg() + '\n');
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size, scale] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.78], ['apple-touch-icon', 180, 0.92]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg(scale)}`);
  await page.screenshot({ path: `${APP_DIR}icons/${name}.png` });
  await page.close();
}
await browser.close();
console.log('Icons written to app/icons');
