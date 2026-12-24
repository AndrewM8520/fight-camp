// The log menu and its forms: weight, lifts, Muay Thai, cardio, meals, key dates, photos
import { $, html, show, append } from '../lib/dom.js';
import { onAction, onChange, onSubmit } from '../lib/actions.js';
import { todayISO, formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { sortLogs, deepEqual } from '../core/merge.js';
import { blockLabel } from '../core/plan.js';
import { bestLift } from '../core/road.js';
import { frequentMeals } from '../core/nutrition.js';
import { askClaude, getKey } from '../services/claude.js';
import { storePhoto, removeImage, imageFor } from '../services/photos.js';
import { deleteCloudPhoto } from '../services/sync.js';
import { commit, openDialog, closeDialog, render } from './app.js';
import { setBlock } from './today.js';
import { flower } from './art.js';
import { toast, bigMoment } from './celebrate.js';

let block = null; // the planned block being logged, if the form was opened from one
let mealChat = [], mealQuestions = 0;
const MAX_QUESTIONS = 3;

const number = id => parseFloat($(id).value) || 0;
const text = id => $(id).value.trim();

function openForm(name, { iso = todayISO(), blockName = null } = {}) {
  block = blockName;
  const form = $(name + 'Form');
  form.reset();
  form.querySelector('input[type="date"]').value = iso;
  const chip = form.querySelector('[data-block-name]');
  if (chip) { chip.hidden = !blockName; chip.textContent = blockName ? blockLabel(blockName) : ''; }
  if ($('dialog-log').open) closeDialog('log');
  openDialog(name);
}

// Weigh-ins are kept oldest first, everything else newest first. Sorting is by date only, so
// the end it's added to decides the order within a day.
export function addEntry(list, entry) {
  const entries = data[list] || [];
  data[list] = list === 'weights' ? [...entries, entry] : [entry, ...entries];
  sortLogs(data);
}

// By value, not identity: a sync swaps every entry for a copy, even between a tap and its undo
export function removeEntry(list, entry) {
  const at = data[list].findIndex(x => deepEqual(x, entry));
  if (at >= 0) data[list] = data[list].toSpliced(at, 1);
}

// Adds an entry (and ticks its block), with an undo that takes both back
function logEntry(form, list, entry, message, after) {
  const { block: name, date } = entry;
  const alreadyTicked = !!name && !!data.blockDone?.[date]?.includes(name);
  closeDialog(form);
  commit(() => { addEntry(list, entry); if (name) setBlock(name, date, true); }, {
    message,
    undo: () => { removeEntry(list, entry); if (name && !alreadyTicked) setBlock(name, date, false); },
  });
  after?.();
}

// ----- lifts -----

const FIRST_EXERCISE = { 'Upper A': 'Bench press', 'Upper B': 'Pull-up (BW + added)', Lower: 'Squat' };

function showLastLift() {
  const isOther = $('liftExercise').value === 'Other';
  $('liftOtherField').hidden = !isOther;
  $('liftOther').required = isOther;
  const name = isOther ? text('liftOther') : $('liftExercise').value;
  const last = data.lifts.find(l => l.exercise === name);
  $('liftHint').textContent = last
    ? `Last time ${last.weight} kg on ${formatShort(last.date)}. Your best is ${bestLift(data, name)} kg.`
    : 'First time logging this one, so it sets your baseline.';
  $('liftWeight').placeholder = last ? String(last.weight) : '';
}

function submitLift() {
  const exercise = $('liftExercise').value === 'Other' ? text('liftOther') : $('liftExercise').value;
  const weight = number('liftWeight');
  if (!exercise || !weight) return toast('Add an exercise and a weight', { bad: true });
  const best = bestLift(data, exercise);
  const entry = { exercise, weight, date: $('liftDate').value, block, isPR: best === null || weight > best };
  logEntry('lift', 'lifts', entry, `${exercise} ${weight} kg`, () => {
    if (best !== null && weight > best) {
      bigMoment({ art: flower('full', 'flower--big'), title: 'New PR', text: `${exercise} ${weight} kg, up ${Math.round((weight - best) * 100) / 100} kg.` });
    }
  });
}

// ----- Muay Thai and cardio -----

const USUAL_PARTS = {
  'MT — Technique': ['Stretch', 'Technique', 'Padwork'],
  'MT — Sparring/Clinch': ['Stretch', 'Padwork', 'Light sparring', 'Clinch'],
  'MT — Double': ['Stretch', 'Padwork', 'Light sparring'],
};

function submitMt() {
  const components = [...$('mtForm').querySelectorAll('input[type="checkbox"]:checked')].map(c => c.value);
  logEntry('mt', 'mt', {
    date: $('mtDate').value, duration: number('mtDuration') || 60,
    type: components.join(', ') || 'Mixed class', components,
    intensity: number('mtIntensity') || 7, notes: text('mtNotes'), block,
  }, 'Muay Thai logged');
}

function submitCardio() {
  logEntry('cardio', 'cardio', {
    date: $('cardioDate').value, type: $('cardioType').value, duration: number('cardioDuration'),
    distance: number('cardioDistance') || null, hr: number('cardioHr') || null, block,
  }, 'Cardio logged');
}

function openSession(kind, options = {}) {
  if (kind === 'lift') {
    openForm('lift', options);
    if (FIRST_EXERCISE[options.blockName]) $('liftExercise').value = FIRST_EXERCISE[options.blockName];
    showLastLift();
  } else if (kind === 'mt') {
    openForm('mt', options);
    for (const c of $('mtForm').querySelectorAll('input[type="checkbox"]')) c.checked = !!USUAL_PARTS[options.blockName]?.includes(c.value);
  } else {
    openForm('cardio', options);
    if (options.blockName) $('cardioType').value = 'Easy run';
  }
}

// ----- meals -----

const MEAL_PROMPT = `You estimate calories and protein from natural-language meal descriptions for a fitness app.

Rules:
- If the description is detailed enough (or you can make a confident guess from typical portions), give an estimate immediately
- If portion or specifics are critical and missing, ask ONE clarifying question, never more than one at a time
- Maximum 3 clarifying questions total per meal. After that, estimate with assumptions
- Assume normal home portions unless otherwise stated
- Use UK/Australian conventions (grams, not ounces)

Reference values (per typical serving):
- Chicken breast (150g cooked): 250 kcal, 50g protein
- Beef mince 5% (150g cooked): 280 kcal, 38g protein
- Salmon (150g cooked): 290 kcal, 30g protein
- Whole egg: 75 kcal, 6g protein
- White rice (1 cup cooked, ~200g): 220 kcal, 4g protein
- Oats (60g dry): 230 kcal, 8g protein
- Banana (medium): 100 kcal, 1g protein
- Whey shake (1 scoop in milk): 280 kcal, 30g protein
- Greek yogurt (250g): 150 kcal, 25g protein

Always respond with ONLY a JSON object in this exact shape, nothing else:

{"status": "needs_info" | "ready", "question": "your one question if needs_info", "name": "short 2-5 word meal label if ready", "kcal": <integer if ready>, "protein": <integer grams if ready>, "breakdown": "brief breakdown if ready"}

The "name" field MUST be a short clean label (max 5 words, no portions or sizes), e.g. "Chicken + rice", "Protein shake + banana", "Beef stir-fry", "Spaghetti bolognese", "Greek yogurt bowl". Never quote back the user's full description.

If status is "needs_info", omit name/kcal/protein/breakdown. If status is "ready", omit question.`;

function openMeal(iso) {
  openForm('food', { iso });
  mealChat = [];
  mealQuestions = 0;
  $('mealChat').replaceChildren();
  const usual = frequentMeals(data.food);
  $('usualMeals').hidden = !usual.length;
  show('usualMealsList', html`${usual.map(m => html`<button type="button" class="chip" data-action="usual-meal" data-name="${m.name}" data-kcal="${m.kcal}" data-protein="${m.protein || 0}">${m.name}</button>`)}`);
  $('mealEstimate').textContent = getKey() ? 'Estimate it for me' : 'Estimate it for me (needs an API key, under More)';
  $('mealEstimate').disabled = !getKey();
}

const bubble = (who, content) => append('mealChat', html`<div class="message message--${who}">${content}</div>`);

function estimateMeal() {
  const description = text('mealDescription');
  if (!description) return toast('Describe what you ate first', { bad: true });
  mealChat = [{ role: 'user', content: description }];
  mealQuestions = 0;
  $('mealChat').replaceChildren();
  return askForEstimate();
}

function answerQuestion(el) {
  const input = el.parentElement.querySelector('input');
  const answer = input.value.trim();
  if (!answer) return undefined;
  el.parentElement.remove();
  bubble('me', answer);
  mealChat.push({ role: 'user', content: answer });
  return askForEstimate();
}

async function askForEstimate(isRetry = false) {
  const button = $('mealEstimate'), chat = mealChat;
  button.disabled = true;
  const waiting = bubble('them', 'Working it out…');
  try {
    const reply = await askClaude({ system: MEAL_PROMPT, messages: chat });
    if (chat !== mealChat) return; // the form was reopened for another meal meanwhile
    chat.push({ role: 'assistant', content: reply });
    const result = JSON.parse(reply.match(/\{[\s\S]*\}/)?.[0] || '');
    if (result.status === 'needs_info' && result.question && mealQuestions < MAX_QUESTIONS) {
      mealQuestions++;
      show(waiting, html`<p>${result.question}</p><div class="inline-form"><input type="text" aria-label="Your answer"><button type="button" class="button button--small" data-action="meal-answer">Send</button></div>`);
      waiting.querySelector('input').focus();
      return;
    }
    if (Number.isFinite(Number(result.kcal)) && Number.isFinite(Number(result.protein))) {
      $('mealKcal').value = Math.round(result.kcal);
      $('mealProtein').value = Math.round(result.protein);
      if (!text('mealName')) $('mealName').value = String(result.name || chat[0].content).slice(0, 40);
      show(waiting, html`<p><b>${Math.round(result.kcal)} kcal, ${Math.round(result.protein)} g protein</b></p>${result.breakdown ? html`<p>${result.breakdown}</p>` : ''}<p>Filled in below. Change anything that looks off.</p>`);
      return;
    }
    waiting.remove();
    if (isRetry) throw new Error('No estimate came back');
    chat.push({ role: 'user', content: 'No more questions. Give your best estimate now with what you have.' });
    await askForEstimate(true);
  } catch (e) {
    console.error('Meal estimate failed', e);
    const reason = e instanceof SyntaxError ? "The reply couldn't be read." : e.message;
    if (chat === mealChat) show(waiting.isConnected ? waiting : bubble('them', ''), `${reason} You can still type the numbers in below.`);
  } finally {
    button.disabled = false;
  }
}

function submitMeal() {
  const entry = { date: $('mealDate').value, name: text('mealName') || 'Meal', kcal: number('mealKcal'), protein: number('mealProtein') };
  if (!entry.kcal && !entry.protein) return toast('Add the kcal or protein, or tap Estimate', { bad: true });
  logEntry('food', 'food', entry, `${entry.name} added`);
}

// ----- weight, key dates, photos -----

export function logWeight(kg, date = todayISO()) {
  if (!(kg > 20 && kg < 300)) { toast('Enter your weight in kg', { bad: true }); return false; }
  const entry = { kg, date };
  commit(() => addEntry('weights', entry), { message: `${kg.toFixed(1)} kg logged`, undo: () => removeEntry('weights', entry) });
  return true;
}

function submitDate() {
  const entry = { id: 'a' + Date.now(), subject: text('dateName'), type: text('dateDetail'), due: $('dateDue').value };
  if (text('dateTime')) entry.time = text('dateTime');
  if (text('datePlace')) entry.location = text('datePlace');
  closeDialog('date');
  commit(() => { data.assessments = [...(data.assessments || []), entry]; }, { message: 'Date added' });
}

async function savePhoto(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const photo = await storePhoto(file, todayISO());
    commit(() => { data.photos = [photo, ...data.photos]; }, { message: 'Photo saved' });
  } catch (e) {
    console.error('Photo failed', e);
    toast("That photo couldn't be read. Try a JPEG or PNG.", { bad: true });
  }
}

async function deletePhoto(id) {
  const photo = data.photos.find(p => p.id === id);
  if (!photo || !confirm(`Delete the photo from ${formatShort(photo.date)}? This can't be undone.`)) return;
  commit(() => { data.photos = data.photos.filter(p => p.id !== id); if (data._photosUp) delete data._photosUp[id]; }, { message: 'Photo deleted' });
  removeImage(id).catch(() => {});
  deleteCloudPhoto(id);
}

// Images load after the grid is drawn, because IndexedDB is asynchronous
export function fillPhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const photo = data.photos.find(p => p.id === img.dataset.photo);
    if (photo) imageFor(photo).then(src => { if (src) img.src = src; });
  }
}

export function installLog() {
  onAction({
    'open-log': () => openDialog('log'),
    'log-weight': () => { openForm('weight'); $('weightKg').focus(); },
    'log-food': el => openMeal(el.dataset.iso),
    'log-session': el => openSession(el.dataset.kind),
    'log-block': el => openSession(el.dataset.kind, { iso: el.dataset.iso, blockName: el.dataset.name }),
    'log-date': () => openForm('date'),
    'usual-meal': el => {
      $('mealName').value = el.dataset.name;
      $('mealKcal').value = el.dataset.kcal;
      $('mealProtein').value = el.dataset.protein;
    },
    'meal-estimate': estimateMeal,
    'meal-answer': answerQuestion,
    'delete-photo': el => deletePhoto(el.dataset.id),
    'add-photo': () => { if ($('dialog-log').open) closeDialog('log'); $('photoInput').click(); },
  });
  onChange({ exercise: showLastLift, photo: savePhoto });
  onSubmit({
    weight: () => { if (logWeight(number('weightKg'), $('weightDate').value)) closeDialog('weight'); },
    'quick-weight': form => { if (logWeight(parseFloat(form.elements.kg.value))) form.reset(); },
    lift: submitLift, mt: submitMt, cardio: submitCardio, food: submitMeal, date: submitDate,
  });
  $('dialog-food').addEventListener('close', () => { mealChat = []; });
  $('dialog-day').addEventListener('close', render);
}
