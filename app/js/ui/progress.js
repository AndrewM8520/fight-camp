// The Progress screen: armband, the month's garland, weight, bench, logs and photos
import { $, html, show } from '../lib/dom.js';
import { onAction } from '../lib/actions.js';
import { todayISO, formatShort, formatMonth, formatFull, localISO, toDate, weekday } from '../lib/dates.js';
import { data } from '../services/store.js';
import { flowerState, ARMBANDS, POINTS } from '../core/game.js';
import { bestLift } from '../core/road.js';
import { blockLabel } from '../core/plan.js';
import { armband, flower, icon } from './art.js';
import { weightChart } from './chart.js';
import { addView, commit, render } from './app.js';
import { addEntry, removeEntry, fillPhotos } from './log.js';

let monthOffset = 0;
let openLog = 'lifts';
const PAGE = 8;
let shown = PAGE;

const LOGS = {
  lifts: { label: 'Lifts', empty: 'No lifts yet. Your first one sets the baseline.', row: l => [`${l.exercise} ${l.weight} kg`, l.isPR ? 'PR' : '', l.block && blockLabel(l.block)] },
  mt: { label: 'MT', empty: 'No sessions yet.', row: s => [`${s.duration || 0} min, effort ${s.intensity || '?'} of 10`, (s.components || []).join(', '), s.notes] },
  cardio: { label: 'Cardio', empty: 'No cardio yet.', row: c => [c.type || 'Cardio', [c.distance && `${c.distance} km`, c.duration && `${c.duration} min`, c.hr && `heart rate ${c.hr}`].filter(Boolean).join(', ')] },
  food: { label: 'Meals', empty: 'No meals yet.', row: m => [m.name || 'Meal', `${m.kcal || 0} kcal, ${m.protein || 0} g protein`] },
  weights: { label: 'Weight', empty: 'No weigh-ins yet.', row: w => [`${w.kg.toFixed(1)} kg`] },
};
const newestFirst = name => {
  const entries = data[name] || [];
  return (name === 'weights' ? entries.toReversed() : [...entries]).sort((a, b) => b.date.localeCompare(a.date));
};

function rankPanel({ points, armband: rank, flowers, fullBlooms }) {
  return html`<section class="panel panel--rank">${armband(rank.band.colours, 'armband--big')}
    <h2>${rank.band.name} armband</h2>
    <p>${points.toLocaleString()} points${rank.next ? `, ${rank.toGo.toLocaleString()} to ${rank.next.name.toLowerCase()}` : ''}</p>
    <progress max="1" value="${rank.progress}" aria-label="Progress to the next armband"></progress>
    <p class="note">${flowers} flowers strung, ${fullBlooms} in full bloom.</p>
    <details><summary>How points work</summary>
      <p class="note">A Muay Thai class or a lift is ${POINTS.mt} points. A run, other cardio or a rest day is ${POINTS.run}. Meals, habits and weigh-ins are ${POINTS.meal} each. Doing training, food and habits in one day adds ${POINTS.fullBloom}, a minimum week adds ${POINTS.minimumWeek} and a full week ${POINTS.fullWeek} more. Nothing is ever taken away for a day you miss.</p>
      <ol class="bands">${ARMBANDS.map((b, i) => html`<li class="${i <= rank.level ? '' : 'bands--later'}">${armband(b.colours)}<span>${b.name}</span><small>${b.points.toLocaleString()}</small></li>`)}</ol>
      <p class="note">These are the app's own bands. Your gym decides the real ones.</p></details></section>`;
}

function monthPanel(ledger, today) {
  const first = toDate(today);
  first.setDate(1);
  first.setMonth(first.getMonth() + monthOffset);
  const firstISO = localISO(first);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: count }, (_, i) => firstISO.slice(0, 8) + String(i + 1).padStart(2, '0'));
  const strung = days.filter(iso => iso <= today && flowerState(ledger.get(iso)) !== 'none').length;
  const lead = (weekday(firstISO) + 6) % 7;
  return html`<section class="panel"><div class="panel-head"><h2>${formatMonth(firstISO)}</h2>
      <span class="stepper"><button class="round" data-action="month" data-step="-1" aria-label="Earlier month">${icon('back')}</button>
      <button class="round" data-action="month" data-step="1" aria-label="Later month" ${monthOffset >= 0 ? html`disabled` : ''}>${icon('next')}</button></span></div>
    <div class="month">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => html`<span class="month-day" aria-hidden="true">${d}</span>`)}
      ${Array.from({ length: lead }, () => html`<span></span>`)}
      ${days.map(iso => {
        const n = Number(iso.slice(8));
        if (iso > today) return html`<span class="month-cell month-cell--later">${n}</span>`;
        const state = flowerState(ledger.get(iso));
        const words = { none: 'nothing tracked', open: 'flower open', full: 'full bloom' }[state];
        return html`<button class="month-cell ${iso === today ? 'month-cell--today' : state === 'none' ? 'month-cell--missed' : ''}" data-action="open-day" data-iso="${iso}" aria-label="${formatFull(iso)}, ${words}">${state === 'none' ? n : flower(state)}</button>`;
      })}</div>
    <p class="note">${strung} ${strung === 1 ? 'flower' : 'flowers'} this month. Tap any day to fill in something you missed.</p></section>`;
}

function benchPanel() {
  const best = bestLift(data, 'Bench press'), goal = data.profile.benchGoal;
  return html`<section class="panel"><h2>Bench press</h2>${best === null
    ? html`<p class="empty">Log a bench session and your best shows here.</p>`
    : html`<div class="meter"><div class="meter-text"><span>${best >= goal ? 'Goal reached' : `${Math.round((goal - best) * 100) / 100} kg to go`}</span><span><b>${best}</b> of ${goal} kg</span></div>
      <progress max="${goal}" value="${Math.min(best, goal)}" aria-label="Bench press"></progress></div>`}</section>`;
}

function logPanel() {
  const { empty, row } = LOGS[openLog];
  const entries = newestFirst(openLog);
  return html`<section class="panel"><h2>Logs</h2>
    <div class="segments" role="group" aria-label="Which log">${Object.entries(LOGS).map(([k, l]) => html`<button data-action="show-log" data-log="${k}" aria-pressed="${k === openLog}">${l.label}</button>`)}</div>
    ${entries.length ? html`<ul class="rows">${entries.slice(0, shown).map((entry, i) => {
      const [title, ...details] = row(entry);
      return html`<li><span><b>${title}</b><small>${details.filter(Boolean).join('. ')}</small></span><time datetime="${entry.date}">${formatShort(entry.date)}</time>
        <button class="round" data-action="delete-entry" data-log="${openLog}" data-index="${i}" aria-label="Delete ${title}">${icon('close')}</button></li>`;
    })}</ul>${entries.length > shown ? html`<button class="link" data-action="more-log">Show more (${entries.length} in all)</button>` : ''}`
      : html`<p class="empty">${empty}</p>`}</section>`;
}

const photoPanel = () => html`<section class="panel"><h2>Progress photos</h2>
  <p class="note">Same light, same time, same pose. Sunday morning works well.</p>
  <div class="photos"><button class="add-photo" data-action="add-photo">${icon('plus')}Add a photo</button>
    ${data.photos.map(p => html`<figure><img data-photo="${p.id}" alt="Progress photo from ${formatShort(p.date)}"><figcaption>${formatShort(p.date)}</figcaption>
      <button class="round" data-action="delete-photo" data-id="${p.id}" aria-label="Delete photo from ${formatShort(p.date)}">${icon('close')}</button></figure>`)}</div></section>`;

function renderProgress(summary) {
  const today = todayISO();
  const root = show('view-progress', html`<h1 class="page-title">Progress</h1>
    <div class="columns"><div>${rankPanel(summary)}${monthPanel(summary.ledger, today)}</div><div>
      <section class="panel"><h2>Body weight</h2>
        <form class="inline-form" data-submit="quick-weight"><input name="kg" type="number" step="0.1" min="20" max="300" inputmode="decimal" placeholder="Today's weight in kg" aria-label="Today's weight in kg" required><button class="button button--small">Log</button></form>
        <div id="weightChart"></div></section>
      ${benchPanel()}${logPanel()}${photoPanel()}</div></div>`);
  weightChart($('weightChart'), data.weights, data.profile.goalWeight, today);
  fillPhotos(root);
}

export function installProgress() {
  addView('progress', renderProgress);
  onAction({
    month: el => { monthOffset = Math.min(0, monthOffset + Number(el.dataset.step)); render(); },
    'show-log': el => { openLog = el.dataset.log; shown = PAGE; render(); },
    'more-log': () => { shown += 20; render(); },
    'delete-entry': el => {
      const list = el.dataset.log, entry = newestFirst(list)[Number(el.dataset.index)];
      if (entry) commit(() => removeEntry(list, entry), { message: 'Deleted', undo: () => addEntry(list, entry) });
    },
  });
}
