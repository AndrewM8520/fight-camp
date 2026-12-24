// Weight over time: a dot per weigh-in, a 7-day average line, and the goal as a labelled
// reference line. The list of weigh-ins under it is the same data as text.
import { html, show } from '../lib/dom.js';
import { daysBetween, formatShort, addDays } from '../lib/dates.js';

const PAD = { top: 18, right: 10, bottom: 26, left: 32 };

export function weightChart(el, weights, goal, today) {
  // Drawn at the size it's shown, so the labels stay readable on a phone
  const W = Math.max(280, el.clientWidth || 340), H = W < 440 ? 210 : 250;
  // One point per day, the last weigh-in of the day
  const byDay = new Map(weights.map(w => [w.date, w.kg]));
  const from = addDays(today, -180);
  const points = [...byDay].filter(([iso]) => iso >= from && iso <= today).map(([iso, kg]) => ({ iso, kg }));
  if (points.length < 2) {
    show(el, html`<p class="empty">Two weigh-ins and your chart starts here.</p>`);
    return;
  }
  for (const p of points) {
    const week = points.filter(q => q.iso <= p.iso && q.iso > addDays(p.iso, -7));
    p.average = week.reduce((sum, q) => sum + q.kg, 0) / week.length;
  }
  const first = points[0].iso, span = Math.max(1, daysBetween(first, points[points.length - 1].iso));
  const values = [...points.map(p => p.kg), goal].filter(Number.isFinite);
  const low = Math.floor(Math.min(...values) - 0.5), high = Math.ceil(Math.max(...values) + 0.5);
  const x = iso => PAD.left + daysBetween(first, iso) / span * (W - PAD.left - PAD.right);
  const y = kg => H - PAD.bottom - (kg - low) / (high - low) * (H - PAD.top - PAD.bottom);
  for (const p of points) { p.x = x(p.iso); p.y = y(p.average); }

  const step = Math.max(1, Math.ceil((high - low) / 4));
  const ticks = [];
  for (let kg = low; kg <= high; kg += step) ticks.push(kg);
  const line = 'M' + points.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
  const last = points[points.length - 1];

  show(el, html`
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight from ${formatShort(first)} to ${formatShort(last.iso)}. The 7-day average is now ${last.average.toFixed(1)} kg and the goal is ${goal} kg.">
      ${ticks.map(kg => html`<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(kg)}" y2="${y(kg)}" class="chart-grid"/><text x="${PAD.left - 8}" y="${y(kg) + 4}" class="chart-label chart-label--end">${kg}</text>`)}
      <text x="${PAD.left}" y="${H - 6}" class="chart-label">${formatShort(first)}</text>
      <text x="${W - PAD.right}" y="${H - 6}" class="chart-label chart-label--end">${formatShort(last.iso)}</text>
      <line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(goal)}" y2="${y(goal)}" class="chart-goal"/>
      <text x="${PAD.left + 6}" y="${y(goal) - 7}" class="chart-label chart-label--strong">Goal ${goal} kg</text>
      ${points.map(p => html`<circle cx="${p.x}" cy="${y(p.kg)}" r="3" class="chart-dot"/>`)}
      <path d="${line}" class="chart-line"/>
      <g class="chart-cursor" visibility="hidden"><line y1="${PAD.top}" y2="${H - PAD.bottom}"/><circle r="5.500"/></g>
    </svg>
    <p class="chart-readout" aria-live="off"></p>`);

  const svg = el.querySelector('svg'), cursor = el.querySelector('.chart-cursor'), readout = el.querySelector('.chart-readout');
  const rest = `7-day average ${last.average.toFixed(1)} kg. Dots are single weigh-ins.`;
  readout.textContent = rest;
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width * W;
    const p = points.reduce((best, q) => (Math.abs(q.x - px) < Math.abs(best.x - px) ? q : best));
    cursor.setAttribute('visibility', 'visible');
    cursor.setAttribute('transform', `translate(${p.x} 0)`);
    cursor.querySelector('circle').setAttribute('cy', p.y);
    readout.textContent = `${formatShort(p.iso)}: ${p.kg.toFixed(1)} kg, average ${p.average.toFixed(1)} kg`;
  });
  svg.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); readout.textContent = rest; });
}
