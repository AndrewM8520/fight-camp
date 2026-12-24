// The round timer: settings on the Practice screen, then a full screen you can read from
// across the room
import { $, html, show, attr } from '../lib/dom.js';
import { onAction, onChange } from '../lib/actions.js';
import { data } from '../services/store.js';
import { DEFAULT_TIMER, timerAt, cues, phases, roundsDone, clock } from '../core/timer.js';
import { playCue, wakeSound, sleepSound, canOverrideSilent } from '../services/sound.js';
import { commit, openDialog, closeDialog } from './app.js';
import { openMt } from './log.js';
import { icon } from './art.js';

const PRESETS = [
  ['Fight', { rounds: 5, work: 180, rest: 120 }], ['Pads', { rounds: 5, work: 180, rest: 60 }],
  ['Bag', { rounds: 6, work: 120, rest: 60 }], ['Sprints', { rounds: 8, work: 20, rest: 10 }],
];
const WORK = [20, 30, 45, 60, 90, 120, 150, 180, 240, 300], REST = [0, 10, 15, 30, 45, 60, 90, 120, 180];
const WORDS = { ready: 'Get ready', work: 'Fight', rest: 'Rest', done: 'Done' };
const TICK_MS = 100, LATE_MS = 1500; // a sound this late is worse than none

const settings = () => ({ ...DEFAULT_TIMER, ...data.timer });
const plan = ({ rounds, work, rest }) => ({ rounds, work, rest });
let run = null; // { settings, elapsed, since, heard, interval, lock }

export function timerPanel() {
  const now = settings(), total = phases(now).at(-1).to;
  const picker = (name, label, values, unit) => html`<label>${label}<select data-change="timer" name="${name}">${values.map(v => html`<option value="${v}" ${attr('selected', v === now[name])}>${unit(v)}</option>`)}</select></label>`;
  return html`<section class="panel"><h2>Round timer</h2>
    <div class="chips" role="group" aria-label="Presets">${PRESETS.map(([label, preset], i) => html`<button class="chip" data-action="timer-preset" data-index="${i}" aria-pressed="${JSON.stringify(preset) === JSON.stringify(plan(now))}">${label}</button>`)}</div>
    <div class="field-row">${picker('rounds', 'Rounds', Array.from({ length: 15 }, (_, i) => i + 1), v => v)}
      ${picker('work', 'Round', WORK, v => clock(v * 1000))}${picker('rest', 'Rest', REST, v => (v ? clock(v * 1000) : 'None'))}</div>
    ${canOverrideSilent ? html`<label class="check"><input type="checkbox" data-change="timer-loud" ${attr('checked', now.loud)}>Sound even on silent (this pauses your music)</label>` : ''}
    <button class="button" data-action="open-timer">${icon('timer')}Start</button>
    <p class="note">${clock(total)} in all, with 10 seconds to get your gloves on. The bell warns you 10 seconds before each round ends.</p></section>`;
}

// ----- running -----

const elapsed = () => run.elapsed + (run.since === null ? 0 : Date.now() - run.since);

async function stayAwake() {
  try { run.lock = await navigator.wakeLock?.request('screen'); } catch { /* low battery, or not supported */ }
}

function openTimer() {
  closeDialog('log');
  const now = settings();
  run = { settings: plan(now), cues: cues(now), elapsed: 0, since: Date.now(), heard: -1, lock: null };
  wakeSound(!!now.loud); // has to happen in the tap itself
  openDialog('timer');
  run.interval = setInterval(tick, TICK_MS);
  stayAwake();
  tick();
}

function tick() {
  const at = elapsed(), state = timerAt(run.settings, at);
  const cue = run.cues.findLast(c => c.at <= at);
  if (cue && cue.at > run.heard) {
    run.heard = cue.at;
    if (at - cue.at < LATE_MS) playCue(cue.sound);
  }
  draw(state);
  if (state.phase === 'done') { run.elapsed = at; run.since = null; clearInterval(run.interval); run.lock?.release(); }
}

function draw(state) {
  const paused = run.since === null && state.phase !== 'done', { rounds } = run.settings;
  const mode = paused ? 'paused' : state.phase;
  const screen = $('timerBody');
  if (run.shown !== mode) {
    run.shown = mode;
    show(screen, html`<p class="timer-phase"></p><p class="timer-clock" role="timer"></p><p class="timer-round"></p>
      <div class="buttons">${mode === 'done' ? '' : html`<button class="button button--quiet" data-action="timer-pause">${paused ? 'Carry on' : 'Pause'}</button>`}
        ${paused || mode === 'done' ? html`<button class="button" data-action="timer-log">Log this session</button>` : ''}
        <button class="button button--quiet" data-action="close" data-dialog="timer">${mode === 'done' ? 'Close' : 'Stop'}</button></div>`);
  }
  $('dialog-timer').dataset.phase = state.warning ? 'warning' : mode;
  const set = (name, text) => { const el = screen.querySelector(`.timer-${name}`); if (el.textContent !== text) el.textContent = text; };
  set('phase', paused ? 'Paused' : state.warning ? 'Last 10 seconds' : WORDS[state.phase]);
  set('clock', clock(state.left));
  set('round', state.phase === 'done' ? `${rounds} ${rounds === 1 ? 'round' : 'rounds'}` : state.phase === 'rest' ? `Round ${state.round + 1} of ${rounds} next` : `Round ${state.round} of ${rounds}`);
}

function pause() {
  if (run.since === null) { run.since = Date.now(); run.interval = setInterval(tick, TICK_MS); stayAwake(); } else { run.elapsed = elapsed(); run.since = null; clearInterval(run.interval); run.lock?.release(); }
  tick();
}

function logRounds() {
  const { settings: done } = run, rounds = roundsDone(done, elapsed()), minutes = Math.max(1, Math.round(elapsed() / 60000));
  closeDialog('timer');
  openMt({ parts: ['Bag work'], minutes, notes: rounds ? `${rounds} × ${clock(done.work * 1000)} rounds` : '' });
}

function stop() {
  if (!run) return;
  clearInterval(run.interval);
  run.lock?.release();
  sleepSound();
  run = null;
}

const change = values => commit(() => { data.timer = { ...settings(), ...values }; }, { quiet: true });

export function installTimer() {
  onAction({
    'open-timer': openTimer, 'timer-pause': pause, 'timer-log': logRounds,
    'timer-preset': el => change(PRESETS[Number(el.dataset.index)][1]),
  });
  onChange({ timer: el => change({ [el.name]: Number(el.value) }), 'timer-loud': el => change({ loud: el.checked }) });
  $('dialog-timer').addEventListener('close', stop);
  // The screen lock is dropped when the app goes to the background
  document.addEventListener('visibilitychange', () => { if (run?.since && document.visibilityState === 'visible') stayAwake(); });
}
