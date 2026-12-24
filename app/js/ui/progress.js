// The Progress screen: armband, the month's garland, strength, weight, sleep, logs, photos
import { $, html, show } from '../lib/dom.js';
import { onAction } from '../lib/actions.js';
import { todayISO, formatShort, formatMonth, formatFull, localISO, toDate, weekday } from '../lib/dates.js';
import { data } from '../services/store.js';
import { flowerState, dayJobs, ARMBANDS, POINTS } from '../core/game.js';
import { sessions, describeSets } from '../core/gym.js';
import { blockLabel } from '../core/plan.js';
import { armband, flower, icon } from './art.js';
import { weightChart } from './chart.js';
import { addView, render } from './app.js';
import { swapEntries } from './entries.js';
import { editEntry, fillPhotos } from './log.js';
import { macroText } from './food.js';
import { recoveryPanel } from './checkin.js';
import { strengthPanel, drawStrength } from './strength.js';

let monthOffset = 0;
let openLog = 'lifts';
const PAGE = 8;
let shown = PAGE;

const LOGS = {
  lifts: { label: 'Gym', empty: 'No sessions yet. Your first one sets the baseline.', row: s => [s.block ? blockLabel(s.block) : 'Gym session', ...s.entries.map(l => `${l.exercise} ${describeSets(l)}${l.isPR ? ' (PR)' : ''}`)] },
  mt: { label: 'MT', empty: 'No sessions yet.', row: s => [`${s.duration || 0} min, effort ${s.intensity || '?'} of 10`, (s.components || []).join(', '), s.notes] },
  cardio: { label: 'Cardio', empty: 'No cardio yet.', row: c => [c.type || 'Cardio', [c.distance && `${c.distance} km`, c.duration && `${c.duration} min`, c.hr && `heart rate ${c.hr}`].filter(Boolean).join(', ')] },
  food: { label: 'Meals', empty: 'No meals yet.', row: m => [m.name || 'Meal', macroText(m)] },
  weights: { label: 'Weight', empty: 'No weigh-ins yet.', row: w => [`${w.kg.toFixed(1)} kg`] },
};
// Newest first. A gym session is all the lifts of one block on one day.
const newestFirst = name => {
  if (name === 'lifts') return sessions(data.lifts);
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
      <p class="note">A Muay Thai class or a lift is ${POINTS.mt} points. A run, other cardio or a rest day is ${POINTS.run}. Meals, habits, weigh-ins and check-ins are ${POINTS.meal} each. Russian earns up to ${POINTS.russianPerDay} a day. Doing training, food and habits in one day adds ${POINTS.fullBloom}, a minimum week adds ${POINTS.minimumWeek} and a full week ${POINTS.fullWeek} more. Nothing is ever taken away for a day you miss.</p>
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

function logPanel() {
  const { empty, row } = LOGS[openLog];
  const entries = newestFirst(openLog);
  return html`<section class="panel"><h2>Logs</h2><p class="note">Tap anything to change it.</p>
    <div class="segments" role="group" aria-label="Which log">${Object.entries(LOGS).map(([k, l]) => html`<button data-action="show-log" data-log="${k}" aria-pressed="${k === openLog}">${l.label}</button>`)}</div>
    ${entries.length ? html`<ul class="rows">${entries.slice(0, shown).map((entry, i) => {
      const [title, ...details] = row(entry);
      return html`<li><button class="row-main" data-action="edit-entry" data-log="${openLog}" data-index="${i}"><b>${title}</b>${details.filter(Boolean).map(d => html`<small>${d}</small>`)}</button><time datetime="${entry.date}">${formatShort(entry.date)}</time>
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
  const today = todayISO(), trained = iso => { const day = summary.ledger.get(iso); return !!day && !day.rest && dayJobs(day).train; };
  const root = show('view-progress', html`<h1 class="page-title">Progress</h1>
    <div class="columns"><div>${rankPanel(summary)}${monthPanel(summary.ledger, today)}${strengthPanel()}</div><div>
      <section class="panel"><h2>Body weight</h2>
        <form class="inline-form" data-submit="quick-weight"><input name="kg" type="number" step="0.1" min="20" max="300" inputmode="decimal" placeholder="Today's weight in kg" aria-label="Today's weight in kg" required><button class="button button--small">Log</button></form>
        <div class="chart" id="weightChart"></div></section>
      ${recoveryPanel(today, trained)}${logPanel()}${photoPanel()}</div></div>`);
  weightChart($('weightChart'), data.weights, data.profile.goalWeight, today);
  drawStrength();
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
      if (entry) swapEntries(list, entry.entries || [entry], [], { message: 'Deleted' });
    },
    'edit-entry': el => editEntry(el.dataset.log, newestFirst(el.dataset.log)[Number(el.dataset.index)]),
  });
}
