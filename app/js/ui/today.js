// The Today screen, and the sheet for filling in any single day
import { $, html, show } from '../lib/dom.js';
import { onAction } from '../lib/actions.js';
import { todayISO, addDays, weekStart, weekDates, daysBetween, formatWeekday, formatFull } from '../lib/dates.js';
import { data, save } from '../services/store.js';
import { blocksFor, blockLabel, isBusyWeek, HABITS, MINIMUM, FULL } from '../core/plan.js';
import { weekCounts, meets, remaining } from '../core/week.js';
import { flowerState, dayJobs } from '../core/game.js';
import { describeSets } from '../core/gym.js';
import { garland, flower, icon, armband } from './art.js';
import { addView, onRender, commit, openDialog, render } from './app.js';
import { setBlock, doneBlocks, loggedFor } from './entries.js';
import { foodPanel } from './food.js';
import { checkinCard } from './checkin.js';

const COMEBACK_DAYS = 3;
let gap = 0;       // days since the app was last opened, on any device
let dayOpen = null; // the day showing in the day sheet

// ----- changes -----

const ticksFor = iso => ((data.habits ||= {})[iso] ||= {});
const setTick = (key, iso, on) => { ticksFor(iso)[key] = on; };

function toggleBlock(name, iso) {
  const done = !doneBlocks(iso).includes(name);
  commit(() => setBlock(name, iso, done), {
    message: `${blockLabel(name)} ${done ? 'done' : 'un-ticked'}`,
    undo: done ? () => setBlock(name, iso, false) : null,
  });
}

function toggleRest(iso) {
  const on = !ticksFor(iso)._rest;
  commit(() => setTick('_rest', iso, on), { message: on ? 'Rest day logged' : 'Rest un-ticked' });
}

function toggleHabit(key, iso) {
  const on = !ticksFor(iso)[key];
  const label = HABITS.find(h => h.key === key).label;
  commit(() => setTick(key, iso, on), { message: on ? label : `${label} un-ticked` });
}

// ----- opening the app -----

export function noteOpen() {
  const today = todayISO();
  const last = data.lastOpenISO;
  if (last && last !== today) gap = daysBetween(last, today);
  if (last !== today) { data.lastOpenISO = today; save(); }
}

// After a sync: if another device was opened more recently, the gap is shorter
export function noteOtherDevices(lastOpenElsewhere) {
  if (lastOpenElsewhere) gap = Math.min(gap, Math.max(0, daysBetween(lastOpenElsewhere, todayISO())));
}

// ----- pieces -----

function weekFlowers(ledger, today) {
  return weekDates(weekStart(today)).map(iso => {
    const state = flowerState(ledger.get(iso));
    const isToday = iso === today, isFuture = iso > today;
    const shown = state !== 'none' ? state : isToday || isFuture ? 'bud' : 'leaf';
    const spoken = { open: 'flower open', full: 'full bloom', leaf: 'nothing tracked yet', bud: 'not open yet' }[shown];
    return { iso, state: shown, isToday, isFuture, label: `${formatFull(iso)}, ${spoken}. Open this day.` };
  });
}

function statusLine({ todayState, todayJobs }) {
  if (todayState === 'full') return 'Full bloom. The whole day is done.';
  if (todayState === 'none') return "Track one thing to open today's flower.";
  const left = [!todayJobs.train && 'training', !todayJobs.food && 'food', !todayJobs.habits && 'habits'].filter(Boolean);
  const list = left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left.at(-1)}` : left[0];
  return `${list[0].toUpperCase()}${list.slice(1)} to go for full bloom.`;
}

const jobMark = done => html`<span class="job-mark">${flower(done ? 'open' : 'bud')}<span class="sr-only">${done ? 'done' : 'not done yet'}</span></span>`;

function blockRow(block, iso) {
  const label = blockLabel(block.name);
  if (block.kind === 'rest') {
    const rested = !!data.habits?.[iso]?._rest;
    return html`<div class="block ${rested ? 'block--done' : ''}">
      <h3>Rest day</h3><p>${block.detail}</p>
      <div class="buttons"><button class="button ${rested ? 'button--quiet' : ''}" data-action="rest" data-iso="${iso}" aria-pressed="${rested}">${icon(rested ? 'tick' : 'rest')}${rested ? 'Rested' : 'Mark as rested'}</button></div>
    </div>`;
  }
  const done = doneBlocks(iso).includes(block.name), logged = loggedFor(block.name, iso), sets = logged.filter(l => l.exercise);
  return html`<div class="block ${done ? 'block--done' : ''}">
    <h3>${label}</h3>${sets.length ? html`<ul class="lifted">${sets.map(l => html`<li><b>${l.exercise}</b> ${describeSets(l)}</li>`)}</ul>` : html`<p>${block.detail}</p>`}
    <div class="buttons">
      <button class="button ${done ? 'button--quiet' : ''}" data-action="block" data-name="${block.name}" data-iso="${iso}" aria-pressed="${done}">${icon('tick')}${done ? 'Done' : 'Mark done'}</button>
      <button class="button button--quiet" data-action="log-block" data-kind="${block.kind}" data-name="${block.name}" data-iso="${iso}">${logged.length ? 'Edit details' : block.kind === 'lift' ? 'Log sets' : 'Add details'}</button>
    </div>
  </div>`;
}

function habitRow(ledger, iso) {
  const ticks = data.habits?.[iso] || {};
  const lastSeven = key => Array.from({ length: 7 }, (_, i) => addDays(iso, -i)).filter(d => ledger.get(d)?.habits.has(key)).length;
  return html`<div class="habits">${HABITS.map(h => html`
    <button class="habit" data-action="habit" data-key="${h.key}" data-iso="${iso}" aria-pressed="${!!ticks[h.key]}">
      <span class="habit-face">${icon(h.icon)}</span><span>${h.label}</span><small>${lastSeven(h.key)} of 7</small>
    </button>`)}</div>`;
}

function weekPanel(ledger, today) {
  const busy = isBusyWeek(data, today);
  const counts = weekCounts(ledger, weekStart(today));
  const target = busy ? MINIMUM : FULL;
  const rows = [['mt', 'Muay Thai'], ['upper', 'Upper body'], ['lower', 'Lower body'], ['run', 'Run']].filter(([k]) => target[k]);
  const hitMinimum = meets(counts, MINIMUM), hitTarget = meets(counts, target);
  const toGo = remaining(counts, hitMinimum ? target : MINIMUM).join(', ');
  const message = hitTarget ? (busy ? 'Minimum done. That makes it a good week.' : 'Full plan done. Huge week.')
    : hitMinimum ? `Minimum done. Left for the full plan: ${toGo}.` : `Left for your minimum: ${toGo}.`;
  return html`<div class="panel-head"><h2>This week</h2><span class="tag">${busy ? 'Minimum plan' : 'Full plan'}</span></div>
    <dl class="counts">${rows.map(([key, label]) => html`<div><dt>${label}</dt><dd>
      <span class="pips" aria-hidden="true">${Array.from({ length: target[key] }, (_, i) => html`<i class="pip ${i < counts[key] ? 'pip--done' : ''} ${i >= MINIMUM[key] ? 'pip--extra' : ''}"></i>`)}</span>
      <span>${Math.min(counts[key], target[key])} of ${target[key]}</span></dd></div>`)}</dl>
    <p class="note">${message}</p>
    <button class="link" data-action="busy-week">${busy ? 'Go back to the full plan' : 'Hectic week? Switch to the minimum plan'}</button>`;
}

function notices(summary, today) {
  if (gap >= COMEBACK_DAYS && data.comebackDismissed !== today) {
    return html`<section class="panel panel--notice"><h2>Good to see you</h2>
      <p>It's been ${gap} days. There's nothing to catch up on: your ${summary.flowers} flowers are still here, and one small thing opens today's.</p>
      <div class="buttons"><button class="button" data-action="log-weight">Log my weight</button><button class="button button--quiet" data-action="dismiss-comeback">Close</button></div></section>`;
  }
  if (!data.introSeen && summary.flowers > 0) {
    return html`<section class="panel panel--notice"><h2>Your garland has already started</h2>
      <p>Everything you've logged so far counts: ${summary.flowers} flowers, ${summary.points.toLocaleString()} points and the ${summary.armband.band.name.toLowerCase()} armband. Fighters wear a garland into the ring. This one is yours to build.</p>
      <div class="buttons"><button class="button" data-action="dismiss-intro">Got it</button></div></section>`;
  }
  return '';
}

// ----- the screen -----

function renderToday(summary) {
  const today = todayISO();
  const { ledger, armband: rank, points, run, todayJobs } = summary;
  show('view-today', html`
    <header class="hero">
      ${garland(weekFlowers(ledger, today))}
      <div class="hero-text"><h1>${formatWeekday(today)}</h1><p>${statusLine(summary)}</p></div>
    </header>
    <button class="rank" data-action="go" data-view="progress">${armband(rank.band.colours)}
      <span><b>${rank.band.name} armband</b><small>${rank.next ? `${rank.toGo.toLocaleString()} points to ${rank.next.name.toLowerCase()}` : `${points.toLocaleString()} points`}</small></span>
      ${run >= 2 ? html`<span class="run"><b>${run}</b><small>days in a row</small></span>` : ''}</button>
    ${notices(summary, today)}
    <div class="columns"><div>
      ${checkinCard(today)}
      <section class="panel panel--main"><div class="panel-head"><h2>Train</h2>${jobMark(todayJobs.train)}</div>${blocksFor(data, today).map(b => blockRow(b, today))}</section>
      <section class="panel"><div class="panel-head"><h2>Food</h2>${jobMark(todayJobs.food)}</div>${foodPanel(ledger.get(today), today)}</section>
    </div><div>
      <section class="open-section"><div class="panel-head"><h2>Habits</h2>${jobMark(todayJobs.habits)}</div>${habitRow(ledger, today)}</section>
      <section class="panel">${weekPanel(ledger, today)}</section>
    </div></div>`);
}

// ----- one day -----

export function openDay(iso) {
  dayOpen = iso;
  openDialog('day');
  render();
}

function renderDay({ ledger }) {
  if (!dayOpen || !$('dialog-day').open) return;
  const iso = dayOpen, day = ledger.get(iso), jobs = dayJobs(day);
  $('dayTitle').textContent = formatFull(iso);
  show('dayBody', html`
    <div class="day-state">${flower({ none: iso === todayISO() ? 'bud' : 'leaf' }[flowerState(day)] || flowerState(day), 'flower--big')}</div>
    <div class="panel-head"><h3>Train</h3>${jobMark(jobs.train)}</div>${blocksFor(data, iso).map(b => blockRow(b, iso))}
    <div class="panel-head"><h3>Food</h3>${jobMark(jobs.food)}</div>${foodPanel(day, iso)}
    <div class="panel-head"><h3>Habits</h3>${jobMark(jobs.habits)}</div>${habitRow(ledger, iso)}
    ${checkinCard(iso)}`);
}

export function installToday() {
  addView('today', renderToday);
  onRender(renderDay); // the sheet can be open over any screen
  onAction({
    'open-day': el => openDay(el.dataset.iso),
    block: el => toggleBlock(el.dataset.name, el.dataset.iso),
    rest: el => toggleRest(el.dataset.iso),
    habit: el => toggleHabit(el.dataset.key, el.dataset.iso),
    'busy-week': () => {
      const monday = weekStart(todayISO()), busy = isBusyWeek(data, todayISO());
      commit(() => { data.busyWeek = busy ? null : monday; }, { message: busy ? 'Back to the full plan' : 'Minimum plan until Monday' });
    },
    'dismiss-comeback': () => commit(() => { data.comebackDismissed = todayISO(); }, { quiet: true }),
    'dismiss-intro': () => commit(() => { data.introSeen = true; }, { quiet: true }),
  });
}
