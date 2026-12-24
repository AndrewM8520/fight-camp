// A line over time with a dot for each entry and, if there is one, the goal as a labelled
// reference line. Everything it shows is also in a list on the same screen.
import { html, show } from '../lib/dom.js';
import { daysBetween, formatShort, addDays } from '../lib/dates.js';

const PAD = { top: 18, right: 10, bottom: 26, left: 32 };
const HALF_YEAR = 180;
const STEPS = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];

// points: [{ iso, y, dot, text }], oldest first. y is the line, dot the single entry, and
// text what to say when you touch it.
export function lineChart(el, { points, goal = null, unit, empty, label, note }) {
  if (points.length < 2) { show(el, html`<p class="empty">${empty}</p>`); return; }
  // Drawn at the size it's shown, so the labels stay readable on a phone
  const W = Math.max(260, el.clientWidth || 340), H = W < 440 ? 210 : 250;
  const first = points[0].iso, last = points.at(-1), span = Math.max(1, daysBetween(first, last.iso));
  const values = [...points.flatMap(p => [p.y, p.dot]), goal].filter(Number.isFinite);
  const least = Math.min(...values), most = Math.max(...values);
  const step = STEPS.find(s => (most - least + s) / s <= 5) || 200;
  const low = Math.max(0, Math.floor(least / step) * step), high = Math.max(low + step, Math.ceil(most / step) * step);
  const x = iso => PAD.left + daysBetween(first, iso) / span * (W - PAD.left - PAD.right);
  const y = v => H - PAD.bottom - (v - low) / (high - low) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const placed = points.map(p => ({ ...p, px: x(p.iso), py: y(p.y) }));
  // The goal's label goes under its line when there's no room above it
  const goalY = goal === null ? 0 : y(goal), goalText = goalY < PAD.top + 8 ? goalY + 17 : goalY - 7;

  show(el, html`
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}, ${formatShort(first)} to ${formatShort(last.iso)}. Now ${Math.round(last.y * 10) / 10} ${unit}${goal === null ? '' : `, and the goal is ${goal} ${unit}`}.">
      ${ticks.map(v => html`<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(v)}" y2="${y(v)}" class="chart-grid"/><text x="${PAD.left - 8}" y="${y(v) + 4}" class="chart-label chart-label--end">${v}</text>`)}
      <text x="${PAD.left}" y="${H - 6}" class="chart-label">${formatShort(first)}</text>
      <text x="${W - PAD.right}" y="${H - 6}" class="chart-label chart-label--end">${formatShort(last.iso)}</text>
      ${goal === null ? '' : html`<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${goalY}" y2="${goalY}" class="chart-goal"/>
        <text x="${PAD.left + 6}" y="${goalText}" class="chart-label chart-label--strong">Goal ${goal} ${unit}</text>`}
      ${placed.map(p => html`<circle cx="${p.px}" cy="${y(p.dot)}" r="3" class="chart-dot"/>`)}
      <path d="M${placed.map(p => `${p.px.toFixed(1)} ${p.py.toFixed(1)}`).join('L')}" class="chart-line"/>
      <g class="chart-cursor" visibility="hidden"><line y1="${PAD.top}" y2="${H - PAD.bottom}"/><circle r="5.500"/></g>
    </svg>
    <p class="chart-readout" aria-live="off">${note}</p>`);

  const svg = el.querySelector('svg'), cursor = el.querySelector('.chart-cursor'), readout = el.querySelector('.chart-readout');
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect(), px = (e.clientX - box.left) / box.width * W;
    const p = placed.reduce((best, q) => (Math.abs(q.px - px) < Math.abs(best.px - px) ? q : best));
    cursor.setAttribute('visibility', 'visible');
    cursor.setAttribute('transform', `translate(${p.px} 0)`);
    cursor.querySelector('circle').setAttribute('cy', p.py);
    readout.textContent = p.text;
  });
  svg.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); readout.textContent = note; });
}

// Body weight: a dot per weigh-in and a 7-day average line, over the last six months
export function weightChart(el, weights, goal, today) {
  const from = addDays(today, -HALF_YEAR);
  // One point per day, the last weigh-in of the day
  const days = [...new Map(weights.map(w => [w.date, w.kg]))].filter(([iso]) => iso >= from && iso <= today).map(([iso, kg]) => ({ iso, kg }));
  const points = days.map(({ iso, kg }) => {
    const week = days.filter(q => q.iso <= iso && q.iso > addDays(iso, -7));
    const average = week.reduce((sum, q) => sum + q.kg, 0) / week.length;
    return { iso, y: average, dot: kg, text: `${formatShort(iso)}: ${kg.toFixed(1)} kg, average ${average.toFixed(1)} kg` };
  });
  lineChart(el, {
    points, goal, unit: 'kg', empty: 'Two weigh-ins and your chart starts here.', label: 'Weight, 7-day average',
    note: points.length ? `7-day average ${points.at(-1).y.toFixed(1)} kg. Dots are single weigh-ins.` : '',
  });
}
