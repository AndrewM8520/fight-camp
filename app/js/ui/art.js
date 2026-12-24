// The drawings: marigolds, jasmine, the hanging garland, armbands and line icons. All SVG
// made here, coloured by CSS classes. scripts/make-icons.mjs draws the app icon from the
// same marigold.
import { html } from '../lib/dom.js';

const round = n => Math.round(n * 100) / 100;

function petals(count, distance, rx, ry, className, offset = 0) {
  return Array.from({ length: count }, (_, i) =>
    `<ellipse cx="0" cy="${-distance}" rx="${rx}" ry="${ry}" class="${className}" transform="rotate(${round(offset + i * 360 / count)})"/>`).join('');
}

// A marigold is layer on layer of ruffled petals. Full bloom adds a ring of pink.
export function marigoldPaths({ full = false } = {}) {
  return (full ? petals(11, 36, 10.5, 12, 'petal-pink', 8) : '')
    + petals(12, 26, 9, 10, 'petal-outer')
    + petals(10, 17, 8, 9, 'petal-mid', 18)
    + petals(7, 8.5, 6, 7, 'petal-inner', 10)
    + '<circle r="5" class="petal-heart"/>';
}

const JASMINE_BUD = '<g transform="scale(2.3)"><path d="M0-17C9-8 9 6 0 14C-9 6-9-8 0-17Z" class="bud"/><path d="M-6 10C-3 17 3 17 6 10C3 13-3 13-6 10Z" class="calyx"/></g>';
const LEAF = '<g transform="scale(2.3)"><path d="M-16 5C-9-10 7-13 17-5C9 9-6 13-16 5Z" class="leaf"/><path d="M-14 5C-4 1 5-2 15-5" class="leaf-vein"/></g>';

const ICONS = {
  today: '<circle cx="12" cy="12" r="2.6"/><path d="M12 9.4c-2.6-2-2.6-6 0-6.9 2.600.9 2.600 4.900 0 6.900ZM12 14.600c2.600 2 2.600 6 0 6.900-2.600-.9-2.600-4.900 0-6.900ZM9.400 12c-2 2.600-6 2.600-6.900 0 .9-2.600 4.900-2.600 6.900 0ZM14.600 12c2-2.600 6-2.600 6.900 0-.9 2.600-4.900 2.600-6.900 0Z"/>',
  progress: '<path d="M4 19V5M4 19h16M8 15l4-4 3 2 5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5.500" cy="12" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="18.500" cy="12" r="1.300"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
  moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z"/>',
  scoop: '<path d="M4 10h9v4.500a4.500 4.500 0 0 1-9 0ZM13 11.500h7.500M5.500 7c1-1.500 5-1.500 6 0"/>',
  glove: '<path d="M7 15.500V9.500C7 6 9 4 12.500 4S18 6 18 9v3c0 2-1 3.500-2.500 3.500ZM7 11.500c-2.500 0-3.500-3-1.500-4 1-.5 1.500 0 1.500 0M8 15.500V20h7.500v-4.500"/>',
  bar: '<path d="M3 12h18M6 7v10M18 7v10M3.500 9.500v5M20.500 9.500v5"/>',
  run: '<circle cx="15" cy="4.500" r="1.800"/><path d="M6 10l4-2.500 4 1.500-2.500 5 3.500 2.500v4M11.500 14l-2 3H5.500M14 9l2 2.500h3"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 11a4.500 4.500 0 0 1 7 0M12 11l1.500-2.500"/>',
  bowl: '<path d="M4 11h16a8 8 0 0 1-16 0ZM9 20h6M9 7.500c0-1.500 1-1.500 1-3M14 7.500c0-1.500 1-1.500 1-3"/>',
  rest: '<path d="M5 8h6l-6 7h6M14 4h5l-5 5.500h5"/>',
  camera: '<path d="M4 8.5h3.500l1.500-2.500h6l1.500 2.500H20V19H4Z"/><circle cx="12" cy="13.500" r="3.200"/>',
  timer: '<circle cx="12" cy="13.500" r="7"/><path d="M12 13.500V9.500M10 3.500h4M18 6.500l1.500 1.500"/>',
  note: '<path d="M6 4h9l3.500 3.500V20H6ZM9.500 10.500h5.500M9.500 14h5.500"/>',
  pencil: '<path d="m5 19 1-4L16.500 4.500l3 3L9 18Z"/>',
  bell: '<path d="M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5ZM10 20.500h4"/>',
  tick: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  close: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  next: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18V6L7.500 9.500ZM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
};

// One hidden sprite, added at start-up, that everything below points into
export function installSprite() {
  const flower = (id, body) => `<symbol id="${id}" viewBox="-50 -50 100 100" overflow="visible">${body}</symbol>`;
  const icons = Object.entries(ICONS).map(([id, body]) => `<symbol id="icon-${id}" viewBox="0 0 24 24">${body}</symbol>`).join('');
  const sprite = document.createElement('div');
  sprite.hidden = true;
  sprite.innerHTML = `<svg>${flower('flower-open', marigoldPaths())}${flower('flower-full', marigoldPaths({ full: true }))}`
    + `${flower('flower-bud', JASMINE_BUD)}${flower('flower-leaf', LEAF)}${icons}</svg>`;
  document.body.prepend(sprite);
}

export function icon(name) {
  if (name === 'ya') return html`<span class="icon icon-letter" aria-hidden="true">Я</span>`;
  return html`<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
}

// state: 'open', 'full', 'leaf' (a past day with nothing tracked) or 'bud'
export function flower(state, className = '') {
  return html`<svg class="flower flower--${state} ${className}" viewBox="-50 -50 100 100" aria-hidden="true"><use href="#flower-${state}" x="-50" y="-50" width="100" height="100"/></svg>`;
}

// ----- the week's garland -----

const WIDTH = 390, EDGE_X = 30, TOP_Y = 58, DEPTH = 122;
// t runs 0 to 1 along the string; y dips like something hanging from both ends
const pointAt = t => {
  const u = t * 2 - 1;
  return { x: EDGE_X + t * (WIDTH - EDGE_X * 2), y: TOP_Y + DEPTH * (1 - Math.abs(u) ** 2.4) };
};
const DAY_LETTERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// days: [{ iso, state, isToday, isFuture, label }], Monday first
export function garland(days) {
  const todayIndex = days.findIndex(d => d.isToday);
  const complete = days.every(d => d.state === 'open' || d.state === 'full');
  const beads = [];
  const string = [{ x: 4, y: -24 }];
  const STEPS = 34;
  for (let i = 0; i <= STEPS; i++) {
    const p = pointAt(i / STEPS);
    string.push(p);
    const strung = todayIndex < 0 || (i / STEPS) * 6 <= todayIndex;
    beads.push(html`<circle cx="${round(p.x)}" cy="${round(p.y)}" r="4.2" class="bead ${strung ? '' : 'bead--next'}"/>`);
  }
  string.push({ x: WIDTH - 4, y: -24 });
  const path = 'M' + string.map(p => `${round(p.x)} ${round(p.y)}`).join('L');

  const flowers = days.map((d, i) => {
    const p = pointAt(i / 6);
    const size = d.state === 'full' ? 54 : d.state === 'open' ? 48 : d.isToday ? 44 : 32;
    const labelY = p.y - (d.state === 'leaf' || d.isFuture ? 21 : 32);
    // Placed by the outer group, so the inner one grows from the middle of the flower
    // Monday and Sunday sit against the string, so their names lean inwards
    const [labelX, side] = i === 0 ? [p.x - 8, 'day-name--first'] : i === 6 ? [p.x + 8, 'day-name--last'] : [p.x, ''];
    const body = html`<g transform="translate(${round(p.x)} ${round(p.y)})"><g class="day-flower ${d.isFuture ? 'later' : ''}"><use href="#flower-${d.state}" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}"/></g></g>
      <text x="${round(labelX)}" y="${round(labelY)}" class="day-name ${side}">${DAY_LETTERS[i]}</text>`;
    if (d.isFuture) return html`<g class="day">${body}</g>`;
    return html`<g class="day ${d.isToday ? 'day--today' : ''} day--${d.state}" role="button" tabindex="0" data-action="open-day" data-iso="${d.iso}" aria-label="${d.label}">
      <circle cx="${round(p.x)}" cy="${round(p.y)}" r="26" class="day-target"/>${body}</g>`;
  });

  return html`<svg class="garland" viewBox="0 0 ${WIDTH} 250" role="group" aria-label="This week's garland">
    <path d="${path}" class="string"/>${beads}${tassel(pointAt(0.5), complete)}${flowers}</svg>`;
}

// The tassel is only finished when every day of the week has a flower
function tassel({ x, y }, complete) {
  const strand = (dx, count) => Array.from({ length: count }, (_, i) =>
    html`<ellipse cx="${x + dx * (1 + i * 0.12)}" cy="${y + 26 + i * 9}" rx="3" ry="4.4" class="bead ${complete ? '' : 'bead--next'}"/>`);
  return html`<g>${strand(-9, 4)}${strand(0, 5)}${strand(9, 4)}
    ${complete ? html`<use href="#flower-full" x="${x - 11}" y="${y + 60}" width="22" height="22"/>` : ''}</g>`;
}

// A braided armband (prajioud) with its two loose ends
export function armband(colours, className = '') {
  const [a, b] = colours;
  const braids = Array.from({ length: 7 }, (_, i) => html`
    <path d="M${8 + i * 12} 12c6 0 6 16 12 16" class="braid braid--${a}"/>
    <path d="M${8 + i * 12} 28c6 0 6-16 12-16" class="braid braid--${b}"/>`);
  return html`<svg class="armband ${className}" viewBox="0 0 100 52" aria-hidden="true">
    <path d="M44 28c-2 8-8 11-9 19M54 28c2 8 7 11 8 19" class="braid braid--${b} braid--tail"/>${braids}</svg>`;
}
