// The morning check-in: the card on Today, the sheet, and what it adds up to on Progress
import { $, html, show, attr } from '../lib/dom.js';
import { onAction, onSubmit } from '../lib/actions.js';
import { todayISO, addDays, formatFull, formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { FEELINGS, AREAS, recovery } from '../core/recovery.js';
import { commit, openDialog, closeDialog } from './app.js';
import { icon } from './art.js';

const MORNING_ENDS = 14; // after 2 pm the empty card leaves Today, but the Log menu still has it
const USUAL_SLEEP = 7.5, STEP = 0.5, MOST = 14;
let day = null, sleep = USUAL_SLEEP;

const list = items => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);
const describe = ({ sleep: hours, feel, sore = [] }) => [hours && `${hours} h sleep`, feel && `feeling ${feel === 3 ? 'OK' : FEELINGS[feel - 1].toLowerCase()}`, sore.length && `sore ${list(sore).toLowerCase()}`].filter(Boolean).join(', ');

export function checkinCard(iso) {
  const done = data.checkins?.[iso], isToday = iso === todayISO();
  if (done) {
    return html`<button class="checkin" data-action="log-checkin" data-iso="${iso}">${icon('sun')}<span>${describe(done).replace(/^./, c => c.toUpperCase())}${isToday && done.feel <= 2 ? html`<small>Go easy today. A rest day opens your flower too.</small>` : ''}</span>${icon('pencil')}</button>`;
  }
  if (isToday && new Date().getHours() >= MORNING_ENDS) return '';
  return html`<button class="checkin checkin--empty" data-action="log-checkin" data-iso="${iso}">${icon('sun')}<span>How did you sleep?<small>Ten-second check-in</small></span>${icon('next')}</button>`;
}

export function openCheckin(iso = todayISO()) {
  day = iso;
  const saved = data.checkins?.[iso] || {}, before = data.checkins?.[addDays(iso, -1)];
  sleep = saved.sleep ?? before?.sleep ?? USUAL_SLEEP;
  $('checkinTitle').textContent = iso === todayISO() ? 'Morning check-in' : `Check-in, ${formatFull(iso)}`;
  const chip = (type, name, value, label, on) => html`<label class="chip"><input type="${type}" name="${name}" value="${value}" ${attr('checked', on)} ${attr('required', type === 'radio')}>${label}</label>`;
  show('checkinBody', html`<form id="checkinForm" data-submit="checkin">
    <fieldset><legend>Hours slept</legend><div class="sleep">
      <button type="button" class="round round--big" data-action="sleep" data-step="-1" aria-label="Half an hour less">−</button><output id="sleepHours" aria-live="polite">${sleep}</output>
      <button type="button" class="round round--big" data-action="sleep" data-step="1" aria-label="Half an hour more">+</button></div></fieldset>
    <fieldset><legend>How do you feel?</legend><div class="chips chips--row">${FEELINGS.map((label, i) => chip('radio', 'feel', i + 1, label, saved.feel === i + 1))}</div></fieldset>
    <fieldset><legend>Anything sore?</legend><div class="chips">${AREAS.map(area => chip('checkbox', 'sore', area, area, saved.sore?.includes(area)))}</div></fieldset>
    <button class="button">Save</button></form>`);
  closeDialog('log');
  openDialog('checkin').scrollTop = 0;
}

function submitCheckin(form) {
  const iso = day, picked = new FormData(form), old = data.checkins?.[iso];
  const entry = { sleep, feel: Number(picked.get('feel')), sore: picked.getAll('sore') };
  const put = value => {
    data.checkins = { ...data.checkins, [iso]: value };
    if (!value) delete data.checkins[iso];
  };
  closeDialog('checkin');
  commit(() => put(entry), { message: old ? 'Changes saved' : 'Checked in', undo: () => put(old) });
}

// ----- on Progress -----

const NIGHTS = 14;

export function recoveryPanel(today, trained) {
  const { mornings, averageSleep, bySleep, sore } = recovery(data, today);
  const start = addDays(today, 1 - NIGHTS), days = Array.from({ length: NIGHTS }, (_, i) => addDays(start, i));
  const byDay = new Map(mornings.map(m => [m.iso, m]));
  if (mornings.length < 2) return html`<section class="panel"><h2>Sleep and soreness</h2><p class="empty">Two morning check-ins and this fills in.</p></section>`;
  const W = 340, H = 150, base = 112, top = 14, width = (W - 28) / NIGHTS;
  const most = Math.max(9, ...mornings.map(m => m.sleep || 0)), height = hours => hours / most * (base - top);
  const x = i => 28 + i * width;
  return html`<section class="panel"><h2>Sleep and soreness</h2>
    <svg class="nights" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hours slept each night for the last ${NIGHTS} days, with how you felt under each one">
      ${[4, 8].map(h => html`<line x1="28" x2="${W}" y1="${base - height(h)}" y2="${base - height(h)}" class="chart-grid"/><text x="22" y="${base - height(h) + 4}" class="chart-label chart-label--end">${h}</text>`)}
      ${days.map((iso, i) => {
        const m = byDay.get(iso);
        return html`${m?.sleep ? html`<rect x="${x(i) + 3}" y="${base - height(m.sleep)}" width="${width - 6}" height="${height(m.sleep)}" rx="3" class="night"/>` : ''}
          ${m?.feel ? html`<text x="${x(i) + width / 2}" y="${base + 17}" class="chart-label chart-label--mid ${m.feel <= 2 ? 'chart-label--strong' : ''}">${m.feel}</text>` : ''}
          ${trained(iso) ? html`<circle cx="${x(i) + width / 2}" cy="${base + 29}" r="3.5" class="night-trained"/>` : ''}`;
      })}</svg>
    <p class="note">Bars are hours slept. The numbers are how you felt, 1 wrecked to 5 fresh, and a dot is a day you trained.</p>
    <p>${averageSleep ? `You're averaging ${averageSleep.toFixed(1)} h a night over four weeks.` : ''} ${bySleep ? `After 7 hours or more you feel ${bySleep.long.toFixed(1)} of 5. After less, ${bySleep.short.toFixed(1)}.` : ''} ${sore.length ? `Sore most often: ${list(sore.slice(0, 3).map(s => `${s.area.toLowerCase()} (${s.count})`))}.` : ''}</p>
    <details><summary>As a list</summary><ul class="rows">${mornings.toReversed().map(m => html`<li><span>${describe(m).replace(/^./, c => c.toUpperCase())}</span><time datetime="${m.iso}">${formatShort(m.iso)}</time></li>`)}</ul></details></section>`;
}

export function installCheckin() {
  onAction({
    'log-checkin': el => openCheckin(el.dataset.iso),
    sleep: el => {
      sleep = Math.min(MOST, Math.max(0, sleep + STEP * Number(el.dataset.step)));
      $('sleepHours').textContent = sleep;
    },
  });
  onSubmit({ checkin: submitCheckin });
}
