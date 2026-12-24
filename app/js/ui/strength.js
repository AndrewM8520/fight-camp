// Strength on Progress: one exercise at a time, its line, and every session with the weight,
// the reps and what changed since the time before
import { $, html, attr } from '../lib/dom.js';
import { onAction, onChange } from '../lib/actions.js';
import { formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { historyOf, loggedExercises, describeSets, change, sessions, bestLift, isBodyweight } from '../core/gym.js';
import { icon } from './art.js';
import { lineChart } from './chart.js';
import { render } from './app.js';
import { editEntry } from './log.js';

const BENCH = 'Bench press', PAGE = 5;
let picked = null, shown = PAGE;

const exercises = () => loggedExercises(data.lifts);
function current() {
  const all = exercises();
  return all.includes(picked) ? picked : all.includes(BENCH) ? BENCH : all[0];
}

function benchGoal() {
  const best = bestLift(data, BENCH), goal = data.profile.benchGoal;
  return html`<div class="meter"><div class="meter-text"><span>${best >= goal ? 'Goal reached' : `${Math.round((goal - best) * 100) / 100} kg to go`}</span><span><b>${best}</b> of ${goal} kg</span></div>
    <progress max="${goal}" value="${Math.min(best, goal)}" aria-label="Bench press goal"></progress></div>`;
}

export function strengthPanel() {
  const exercise = current();
  if (!exercise) return html`<section class="panel"><h2>Strength</h2><p class="empty">Log a gym session and every lift gets its own line here.</p><button class="button button--quiet" data-action="log-session" data-kind="lift">${icon('plus')}Log a gym session</button></section>`;
  const history = historyOf(data.lifts, exercise), rows = history.map((day, i) => ({ day, change: change(day, history[i - 1]) })).reverse();
  return html`<section class="panel"><h2>Strength</h2>
    <label><span class="sr-only">Exercise</span><select data-change="strength">${exercises().map(name => html`<option ${attr('selected', name === exercise)}>${name}</option>`)}</select></label>
    ${exercise === BENCH ? benchGoal() : ''}
    <div class="chart" id="strengthChart"></div>
    <ul class="rows">${rows.slice(0, shown).map(({ day, change: c }) => html`<li><button class="row-main" data-action="edit-lift" data-date="${day.date}" data-block="${day.block || ''}"><b>${describeSets(day)}</b><small>${formatShort(day.date)}</small></button><span class="change change--${c.way}">${c.text}</span></li>`)}</ul>
    ${rows.length > shown ? html`<button class="link" data-action="more-strength">Show more (${rows.length} in all)</button>` : ''}</section>`;
}

export function drawStrength() {
  const el = $('strengthChart');
  if (!el) return;
  const exercise = current(), history = historyOf(data.lifts, exercise);
  // With no added weight, progress is reps
  const byReps = isBodyweight(exercise) && history.every(d => !d.weight);
  const value = d => (byReps ? Math.max(0, ...d.sets.map(s => s.reps)) : d.weight), unit = byReps ? 'reps' : 'kg';
  lineChart(el, {
    points: history.map(d => ({ iso: d.date, y: value(d), dot: value(d), text: `${formatShort(d.date)}: ${describeSets(d)}` })),
    goal: exercise === BENCH ? data.profile.benchGoal : null, unit,
    empty: 'One more session and the line starts here.',
    label: `${exercise}, ${byReps ? 'most reps in a set' : 'heaviest set'} each session`,
    note: byReps ? 'Most reps in a set, each session.' : 'Your heaviest set each session.',
  });
}

export function installStrength() {
  onChange({ strength: el => { picked = el.value; shown = PAGE; render(); } });
  onAction({
    'more-strength': () => { shown += 20; render(); },
    'edit-lift': el => editEntry('lifts', sessions(data.lifts).find(s => s.date === el.dataset.date && (s.block || '') === el.dataset.block)),
  });
}
