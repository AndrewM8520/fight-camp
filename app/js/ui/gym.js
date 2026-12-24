// The gym sheet: a whole session on one screen, weight and reps for every set, with last
// time's numbers in grey. Ticking a set accepts the grey numbers.
import { $, html, show, attr } from '../lib/dom.js';
import { onAction, onChange, onInput, onSubmit } from '../lib/actions.js';
import { todayISO, addDays, formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { blocksFor, blockLabel } from '../core/plan.js';
import { EXERCISES, TEMPLATES, planSession, blankExercise, sessionEntries, newBests, lastTime, hint, describeSets, loggedExercises, isBodyweight } from '../core/gym.js';
import { openDialog, closeDialog } from './app.js';
import { swapEntries, loggedFor, doneBlocks, without } from './entries.js';
import { flower, icon } from './art.js';
import { toast, bigMoment } from './celebrate.js';

// A half-done session survives the phone closing the app between sets
const DRAFT_KEY = 'fc_gym_draft';

let session = null;  // { date, block, exercises: [{ exercise, sets: [{ kg, reps }] }] }, as typed
let replaces = [];   // the entries being edited

const saveDraft = () => { if (!replaces.length) localStorage.setItem(DRAFT_KEY, JSON.stringify(session)); };
const clearDraft = () => localStorage.removeItem(DRAFT_KEY);
function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
    return draft?.exercises && draft.date >= addDays(todayISO(), -1) ? draft : null;
  } catch { return null; }
}

const started = () => session.exercises.some(e => e.sets.some(s => s.kg !== '' || s.reps !== ''));

// Today's gym block if it isn't done yet, so the Log button knows what you're there for
function plannedBlock(iso) {
  return blocksFor(data, iso).find(b => b.kind === 'lift' && !doneBlocks(iso).includes(b.name))?.name || null;
}

export function openGym({ iso, blockName, entries } = {}) {
  const date = iso || todayISO(), block = blockName ?? (entries ? null : plannedBlock(date));
  replaces = entries || (block ? loggedFor(block, date).filter(e => e.exercise) : []);
  const draft = readDraft();
  if (replaces.length) {
    session = { date, block, exercises: replaces.map(e => ({ exercise: e.exercise, topOnly: !e.sets?.length, sets: (e.sets?.length ? e.sets : [{ kg: e.weight, reps: '' }]).map(s => ({ kg: String(s.kg), reps: String(s.reps) })) })) };
  } else if (draft && (!blockName || (draft.block === block && draft.date === date))) {
    session = draft;
  } else {
    session = { date, block, exercises: planSession(data.lifts, block, date) };
  }
  closeDialog('log');
  draw();
  openDialog('gym').scrollTop = 0;
}

// ----- drawing -----

const isDone = set => set.reps !== '' && Number(set.reps) > 0;

function setRow(e, last, set, i, at) {
  const grey = hint(last, i), name = `${e.exercise}, set ${i + 1}`;
  const box = (key, label, mode, step) => html`<input type="number" name="${key}" data-input="gym-set" value="${set[key]}" placeholder="${grey[key] ?? (key === 'kg' && isBodyweight(e.exercise) ? 0 : '')}" min="0" step="${step}" inputmode="${mode}" aria-label="${name}, ${label}">`;
  return html`<li class="set ${isDone(set) ? 'set--done' : ''}" data-exercise="${at}" data-set="${i}"><span aria-hidden="true">${i + 1}</span>
    ${box('kg', 'weight in kg', 'decimal', 'any')}<span aria-hidden="true">×</span>${box('reps', 'reps', 'numeric', '1')}
    <button type="button" class="set-tick" data-action="gym-tick" aria-pressed="${isDone(set)}" aria-label="${name} done">${icon('tick')}</button></li>`;
}

function exerciseCard(e, at) {
  const last = lastTime(data.lifts, e.exercise, session.date);
  return html`<section class="exercise"><div class="panel-head"><h3>${e.exercise}</h3>
      <button type="button" class="round" data-action="gym-remove" data-exercise="${at}" aria-label="Take ${e.exercise} out">${icon('close')}</button></div>
    <p class="note">${last ? `Last time, ${formatShort(last.date)}: ${describeSets(last)}` : 'First time. This sets the baseline.'}</p>
    <div class="set set--head" aria-hidden="true"><span></span><span>${isBodyweight(e.exercise) ? 'added kg' : 'kg'}</span><span></span><span>reps</span><span></span></div>
    <ol class="sets">${e.sets.map((s, i) => setRow(e, last, s, i, at))}</ol>
    <button type="button" class="link" data-action="gym-add-set" data-exercise="${at}">Add a set</button></section>`;
}

function draw() {
  const has = new Set(session.exercises.map(e => e.exercise));
  const mine = loggedExercises(data.lifts).filter(name => !has.has(name)), rest = EXERCISES.filter(name => !has.has(name) && !mine.includes(name));
  const options = names => names.map(name => html`<option>${name}</option>`);
  $('gymTitle').textContent = replaces.length ? 'Edit gym session' : 'Gym session';
  show('gymBody', html`<form id="gymForm" data-submit="gym">
    <div class="field-pair"><label>Session<select data-change="gym-block">${Object.keys(TEMPLATES).map(name => html`<option value="${name}" ${attr('selected', name === session.block)}>${blockLabel(name)}</option>`)}<option value="" ${attr('selected', !session.block)}>Something else</option></select></label>
      <label>Date<input type="date" data-change="gym-date" value="${session.date}" required></label></div>
    ${session.exercises.map(exerciseCard)}
    <label>Add an exercise<select data-change="gym-add"><option value="">Choose one</option>
      ${mine.length ? html`<optgroup label="Yours">${options(mine)}</optgroup>` : ''}<optgroup label="More">${options(rest)}<option value="other">Not on the list</option></optgroup></select></label>
    <div class="inline-form" id="gymOther" hidden><input type="text" maxlength="40" aria-label="Exercise name" placeholder="Exercise name"><button type="button" class="button button--small" data-action="gym-add-other">Add</button></div>
    <p class="note">Grey numbers are last time's. Tick a set to use them, or type your own.</p>
    <button class="button">Save session</button></form>`);
}

// ----- filling it in -----

const rowOf = el => el.closest('.set');
const setOf = row => session.exercises[Number(row.dataset.exercise)].sets[Number(row.dataset.set)];

function showTick(row) {
  const done = isDone(setOf(row));
  row.classList.toggle('set--done', done);
  row.querySelector('.set-tick').setAttribute('aria-pressed', done);
}

function typeSet(input) {
  setOf(rowOf(input))[input.name] = input.value;
  showTick(rowOf(input));
  saveDraft();
}

function tickSet(button) {
  const row = rowOf(button), set = setOf(row), [kg, reps] = row.querySelectorAll('input');
  if (isDone(set)) {
    Object.assign(set, { kg: '', reps: '' });
  } else {
    if (!reps.placeholder) { reps.focus(); return; } // nothing to accept yet
    Object.assign(set, { kg: kg.value || kg.placeholder, reps: reps.value || reps.placeholder });
  }
  kg.value = set.kg;
  reps.value = set.reps;
  showTick(row);
  saveDraft();
}

function addExercise(name) {
  if (!name || session.exercises.some(e => e.exercise.toLowerCase() === name.toLowerCase())) return;
  session.exercises.push(blankExercise(data.lifts, name, session.date));
  saveDraft();
  draw();
  $('gymBody').querySelector('.exercise:last-of-type input')?.focus();
}

function changeBlock(name) {
  session.block = name || null;
  // Before anything's filled in, the exercises follow the session. After that they're yours.
  if (!started() && !replaces.length) session.exercises = planSession(data.lifts, session.block, session.date);
  saveDraft();
  draw();
}

function submitGym() {
  const others = without(data.lifts, replaces);
  const { entries, noWeight } = sessionEntries(session, others);
  if (noWeight.length) return toast(`Add the weight for ${noWeight[0]}, or 0 for bodyweight`, { bad: true });
  if (!entries.length) return toast('Fill in the reps for at least one set', { bad: true });
  const bests = newBests(entries, others), edited = replaces.length > 0;
  const label = session.block ? blockLabel(session.block) : 'Gym session';
  closeDialog('gym');
  clearDraft();
  swapEntries('lifts', replaces, entries, { message: edited ? 'Changes saved' : `${label} logged` });
  if (!bests.length || edited) return undefined;
  const [top] = bests, goal = data.profile.benchGoal;
  if (top.exercise === 'Bench press' && top.best < goal && top.weight >= goal) {
    return bigMoment({ art: flower('full', 'flower--big'), title: `${goal} kg bench`, text: "That was the goal, and you've done it. Set the next one under More." });
  }
  return bigMoment({
    art: flower('full', 'flower--big'), title: bests.length > 1 ? `${bests.length} new PRs` : 'New PR',
    text: bests.map(b => `${b.exercise} ${b.weight} kg, up ${b.up} kg.`).join(' '),
  });
}

export function installGym() {
  onAction({
    'gym-tick': tickSet,
    'gym-add-set': el => { session.exercises[Number(el.dataset.exercise)].sets.push({ kg: '', reps: '' }); saveDraft(); draw(); },
    'gym-remove': el => { session.exercises.splice(Number(el.dataset.exercise), 1); saveDraft(); draw(); },
    'gym-add-other': el => addExercise(el.parentElement.querySelector('input').value.trim()),
  });
  onInput({ 'gym-set': typeSet });
  onChange({
    'gym-block': el => changeBlock(el.value),
    'gym-date': el => { if (el.value) { session.date = el.value; saveDraft(); draw(); } },
    'gym-add': el => { if (el.value === 'other') { $('gymOther').hidden = false; $('gymOther').querySelector('input').focus(); } else addExercise(el.value); },
  });
  onSubmit({ gym: submitGym });
}
