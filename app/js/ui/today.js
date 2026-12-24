// The Today screen, and the sheet for filling in any single day
import { $, html, show } from '../lib/dom.js';
import { onAction, onChange } from '../lib/actions.js';
import { todayISO, addDays, weekStart, weekDates, daysBetween, formatWeekday, formatFull, formatShort, relativeDay } from '../lib/dates.js';
import { data, save } from '../services/store.js';
import { blocksFor, blockLabel, isBusyWeek, HABITS, MINIMUM, FULL } from '../core/plan.js';
import { weekCounts, meets, remaining } from '../core/week.js';
import { flowerState, dayJobs } from '../core/game.js';
import { dailyTargets } from '../core/nutrition.js';
import { milestones, measure, roadState, fightMonth } from '../core/road.js';
import { garland, flower, icon, armband } from './art.js';
import { addView, onRender, commit, openDialog, render } from './app.js';
import { milestoneReached } from './celebrate.js';

const COMEBACK_DAYS = 3;
let gap = 0;       // days since the app was last opened, on any device
let dayOpen = null; // the day showing in the day sheet

// ----- changes -----

const ticksFor = iso => ((data.habits ||= {})[iso] ||= {});
const doneBlocks = iso => data.blockDone?.[iso] || [];

export function setBlock(name, iso, done) {
  const others = doneBlocks(iso).filter(n => n !== name);
  data.blockDone = { ...data.blockDone, [iso]: done ? [...others, name] : others };
}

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
  const done = doneBlocks(iso).includes(block.name);
  return html`<div class="block ${done ? 'block--done' : ''}">
    <h3>${label}</h3><p>${block.detail}</p>
    <div class="buttons">
      <button class="button ${done ? 'button--quiet' : ''}" data-action="block" data-name="${block.name}" data-iso="${iso}" aria-pressed="${done}">${icon('tick')}${done ? 'Done' : 'Mark done'}</button>
      <button class="button button--quiet" data-action="log-block" data-kind="${block.kind}" data-name="${block.name}" data-iso="${iso}">Add details</button>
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

function foodMeters(day, targets) {
  const meter = (label, value, target, unit) => html`<div class="meter">
    <div class="meter-text"><span>${label}</span><span><b>${Math.round(value).toLocaleString()}</b> of ${target.toLocaleString()} ${unit}</span></div>
    <progress max="${target}" value="${Math.min(value, target)}" aria-label="${label}"></progress></div>`;
  return html`${meter('Energy', day?.kcal || 0, targets.kcal, 'kcal')}${meter('Protein', day?.protein || 0, targets.protein, 'g')}`;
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

function roadPanel(today) {
  const road = roadState(data);
  const all = milestones(data.profile);
  const next = all.filter(m => m.kind !== 'fight' && !road.done[m.id]).slice(0, 2);
  const fight = measure(all.at(-1), data, today);
  const controls = m => m.kind !== 'manual' || road.done[m.id] ? '' : html`<div class="buttons">
    ${m.dated ? html`<label class="inline-field"><span>Date</span><input type="date" value="${road.dates[m.id] || ''}" data-change="road-date" data-id="${m.id}"></label>` : ''}
    <button class="button button--quiet button--small" data-action="milestone" data-id="${m.id}">${icon('tick')}Done</button></div>`;
  return html`<div class="panel-head"><h2>Road to the fight</h2><span class="tag">${fight.label}</span></div>
    ${next.length ? next.map(m => {
      const r = measure(m, data, today);
      return html`<div class="milestone"><div class="milestone-top">${icon(m.icon)}<h3>${m.name}</h3><span>${r.label}</span></div>
        ${m.kind === 'manual' ? '' : html`<progress max="1" value="${r.progress}" aria-label="${m.name}"></progress>`}
        ${r.note ? html`<p class="note">${r.note}</p>` : ''}${controls(m)}</div>`;
    }) : html`<p class="note">Every milestone is done. Go and win the fight.</p>`}
    <details><summary>All ${all.length} milestones, ${all.filter(m => road.done[m.id]).length} done</summary>
      <ol class="ladder">${all.map(m => html`<li class="${road.done[m.id] ? 'ladder--done' : ''}">
        ${icon(road.done[m.id] ? 'tick' : m.icon)}<span>${m.name}</span>
        ${m.kind === 'fight' ? html`<label><span class="sr-only">Fight date</span><input type="date" value="${road.fightDate}" data-change="road-date" data-id="fight"></label>`
          : road.done[m.id] ? html`<small>${formatShort(road.done[m.id])}</small>${m.kind === 'manual' ? html`<button class="link" data-action="milestone" data-id="${m.id}">Undo</button>` : ''}`
          : html`<small>${measure(m, data, today).label}</small>`}</li>`)}</ol>
    </details>`;
}

function keyDates(today) {
  const upcoming = (data.assessments || []).filter(a => a.due >= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 3);
  if (!upcoming.length) return '';
  return html`<section class="panel"><h2>Key dates</h2><ul class="rows">${upcoming.map(a => html`<li>
    <span><b>${a.subject}</b>${a.type ? ` ${a.type}` : ''}<small>${[formatShort(a.due), a.time, a.location].filter(Boolean).join(', ')}</small></span>
    <span>${relativeDay(a.due, today)}</span></li>`)}</ul></section>`;
}

function notices(summary, today) {
  if (gap >= COMEBACK_DAYS && data.comebackDismissed !== today) {
    return html`<section class="panel panel--notice"><h2>Good to see you</h2>
      <p>It's been ${gap} days. There's nothing to catch up on: your ${summary.flowers} flowers are still here, and one small thing opens today's.</p>
      <div class="buttons"><button class="button" data-action="log-weight">Log my weight</button><button class="button button--quiet" data-action="dismiss-comeback">Close</button></div></section>`;
  }
  if (!data.introSeen && summary.flowers > 0) {
    return html`<section class="panel panel--notice"><h2>Your garland has already started</h2>
      <p>Everything you've logged so far counts: ${summary.flowers} flowers, ${summary.points.toLocaleString()} points and the ${summary.armband.band.name.toLowerCase()} armband. Fighters wear a garland into the ring. This one is yours to build until ${fightMonth(data)}.</p>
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
      <section class="panel panel--main"><div class="panel-head"><h2>Train</h2>${jobMark(todayJobs.train)}</div>${blocksFor(data, today).map(b => blockRow(b, today))}</section>
      <section class="panel"><div class="panel-head"><h2>Food</h2>${jobMark(todayJobs.food)}</div>${foodMeters(ledger.get(today), dailyTargets(data))}
        <button class="button button--quiet" data-action="log-food">${icon('plus')}Add a meal</button></section>
      <section class="open-section"><div class="panel-head"><h2>Habits</h2>${jobMark(todayJobs.habits)}</div>${habitRow(ledger, today)}</section>
    </div><div>
      <section class="panel">${weekPanel(ledger, today)}</section>
      <section class="panel">${roadPanel(today)}</section>
      ${keyDates(today)}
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
    <div class="panel-head"><h3>Food</h3>${jobMark(jobs.food)}</div>${foodMeters(day, dailyTargets(data))}
    <button class="button button--quiet" data-action="log-food" data-iso="${iso}">${icon('plus')}Add a meal</button>
    <div class="panel-head"><h3>Habits</h3>${jobMark(jobs.habits)}</div>${habitRow(ledger, iso)}`);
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
    milestone: el => {
      const road = roadState(data), { id } = el.dataset, done = !road.done[id];
      commit(() => { if (done) road.done[id] = todayISO(); else delete road.done[id]; }, { quiet: true });
      if (done) milestoneReached(milestones(data.profile).find(m => m.id === id).name);
    },
    'dismiss-comeback': () => commit(() => { data.comebackDismissed = todayISO(); }, { quiet: true }),
    'dismiss-intro': () => commit(() => { data.introSeen = true; }, { quiet: true }),
  });
  onChange({
    'road-date': el => {
      const road = roadState(data), { id } = el.dataset;
      commit(() => {
        if (id === 'fight') road.fightDate = el.value || road.fightDate;
        else if (el.value) road.dates[id] = el.value; else delete road.dates[id];
      }, { message: 'Date saved' });
    },
  });
}
