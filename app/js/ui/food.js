// Meals: the food sheet, saved meals and meal prep, and Claude's estimate from a photo or a
// description. The estimate works the same in both forms.
import { $, html, show, append } from '../lib/dom.js';
import { onAction, onChange, onInput, onSubmit } from '../lib/actions.js';
import { todayISO } from '../lib/dates.js';
import { data } from '../services/store.js';
import { MACROS, dailyTargets, frequentMeals, perPortion, portionEntry, portionsLeft } from '../core/nutrition.js';
import { askClaude, getKey } from '../services/claude.js';
import { shrink } from '../services/photos.js';
import { commit, openDialog, closeDialog } from './app.js';
import { swapEntries } from './entries.js';
import { icon } from './art.js';
import { toast } from './celebrate.js';

const LABELS = { kcal: 'Energy (kcal)', protein: 'Protein (g)', carbs: 'Carbs (g)', fat: 'Fat (g)' };
const ON_TODAY = 6; // saved meals shown on Today; the rest are in the sheet
const MAX_QUESTIONS = 3;

let editing = null;                    // the food log entry being changed
let editingMeal = null;                // the saved meal being changed
let sheetDay = null;                   // the day the sheet logs to
let chat = [], questions = 0, photo = null, askFor = '';

const eatenOn = iso => (data.food || []).filter(m => m.date === iso);
const noMacros = meal => Object.fromEntries(Object.entries(meal).filter(([k]) => !MACROS.includes(k)));
const savedMeal = id => (data.meals || []).find(m => m.id === id);
export const macroText = m => [`${Math.round(m.kcal || 0)} kcal`, `${Math.round(m.protein || 0)} g protein`,
  m.carbs !== undefined && `${Math.round(m.carbs)} g carbs`, m.fat !== undefined && `${Math.round(m.fat)} g fat`].filter(Boolean).join(', ');

// ----- on Today and in the day sheet -----

export function foodPanel(day, iso) {
  const targets = dailyTargets(data), meals = (data.meals || []).slice(0, ON_TODAY), eaten = eatenOn(iso);
  const splitKnown = !eaten.length || day?.carbs || day?.fat; // older meals only had energy and protein
  const meter = (key, label, unit, big) => {
    const value = Math.round(day?.[key] || 0), target = targets[key];
    return html`<div class="meter ${big ? '' : 'meter--small'}"><div class="meter-text"><span>${label}</span><span><b>${value.toLocaleString()}</b> of ${target.toLocaleString()} ${unit}</span></div>
      <progress max="${target}" value="${Math.min(value, target)}" aria-label="${label}"></progress></div>`;
  };
  return html`${meter('kcal', 'Energy', 'kcal', true)}${meter('protein', 'Protein', 'g', true)}
    ${splitKnown ? html`<div class="field-pair">${meter('carbs', 'Carbs', 'g')}${meter('fat', 'Fat', 'g')}</div>` : ''}
    ${meals.length ? html`<div class="chips" role="group" aria-label="Log a saved meal">${meals.map(m => (m.left === 0
      ? html`<button class="chip chip--out" data-action="log-food" data-iso="${iso}">${m.name}<small>none left</small></button>`
      : html`<button class="chip" data-action="eat" data-id="${m.id}" data-portion="1" data-iso="${iso}">${icon('plus')}${m.name}${typeof m.left === 'number' ? html`<small>${portionsLeft(m)}</small>` : ''}</button>`))}</div>` : ''}
    <button class="button button--quiet" data-action="log-food" data-iso="${iso}">${icon('plus')}Add a meal</button>
    ${eaten.length ? html`<ul class="rows">${eaten.map((m, i) => html`<li><button class="row-main" data-action="edit-eaten" data-iso="${iso}" data-index="${i}"><b>${m.name || 'Meal'}</b><small>${macroText(m)}</small></button>
      <button class="round" data-action="delete-eaten" data-iso="${iso}" data-index="${i}" aria-label="Delete ${m.name || 'meal'}">${icon('close')}</button></li>`)}</ul>` : ''}`;
}

function eat({ id, portion, iso }) {
  const meal = savedMeal(id), entry = portionEntry(meal, Number(portion), iso || todayISO());
  closeDialog('food');
  const size = { 0.5: 'Half a ', 2: 'Double ' }[portion] || '';
  swapEntries('food', [], [entry], { message: `${size}${meal.name} logged${entry.taken ? `, ${portionsLeft({ left: meal.left - entry.taken })}` : ''}` });
}

// ----- the estimate -----

const estimator = batch => (getKey() ? html`<div class="estimator">
    <label>${batch ? 'What goes in the whole batch?' : 'What did you eat?'}<textarea name="description" rows="2" placeholder="${batch ? '1 kg chicken thigh, 500 g dry rice, 2 broccoli, olive oil' : 'Large bowl of chicken, rice and broccoli'}"></textarea></label>
    <div class="buttons"><button type="button" class="button button--quiet" data-action="meal-photo">${icon('camera')}Photo</button><button type="button" class="button button--quiet" data-action="meal-estimate">Estimate</button></div>
    <input type="file" accept="image/*" data-change="meal-photo" aria-label="Photo of the meal" hidden>
    <img class="meal-photo" alt="Your meal" hidden>
    <div class="chat" aria-live="polite"></div></div>`
  : html`<p class="note">Add a Claude API key under More and a photo or a description fills these in for you.</p>`);

const PROMPT = `You estimate the energy and macros of meals for a fitness app, from a photo, a description, or both.

Rules:
- If you can make a confident guess from typical portions, give an estimate immediately.
- If something that would change the numbers a lot is missing, ask ONE short question. Never more than one at a time, and at most 3 for a meal. After that, estimate and say what you assumed.
- With a photo, judge portions from the plate, cutlery and packaging. Trust the description over the photo where they disagree, and read any nutrition label you can see.
- Remember cooking oil, sauces and drinks.
- Use Australian conventions: grams, not ounces.

Reference values per typical serving (kcal, protein, carbs, fat):
- Chicken breast, 150 g cooked: 250, 47, 0, 5
- Beef mince 5% fat, 150 g cooked: 270, 38, 0, 12
- Salmon, 150 g cooked: 300, 33, 0, 18
- Egg: 75, 6, 0, 5
- White rice, 1 cup cooked (about 200 g): 260, 5, 57, 0
- Oats, 60 g dry: 230, 8, 36, 5
- Banana: 105, 1, 27, 0
- Whey shake, 1 scoop in milk: 280, 32, 16, 9
- Olive oil, 1 tablespoon: 120, 0, 0, 14

Set status to "ready" with the numbers, or to "question" with your question and zeros. name is a short label of at most 5 words with no portions, such as "Chicken and rice". breakdown is one short sentence listing the main parts.`;
const BATCH_RULE = '\n\nThis is meal prep: the description or photo is the whole batch, which will be split into portions later. Give the totals for the WHOLE batch, not one portion.';

const whole = { type: 'integer' }, words = { type: 'string' };
const properties = { status: { type: 'string', enum: ['ready', 'question'] }, question: words, name: words, kcal: whole, protein: whole, carbs: whole, fat: whole, breakdown: words };
const SCHEMA = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };

const formOf = el => el.closest('form');
const chatBox = form => form.querySelector('.chat');
const bubble = (form, who, content) => append(chatBox(form), html`<div class="message message--${who}">${content}</div>`);

function resetEstimate() { chat = []; questions = 0; photo = null; }

async function pickPhoto(input) {
  const form = formOf(input), file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    photo = await shrink(file);
  } catch (e) {
    console.error('Photo failed', e);
    toast("That photo couldn't be read. Try a JPEG or PNG.", { bad: true });
    return;
  }
  const preview = form.querySelector('.meal-photo');
  preview.src = photo;
  preview.hidden = false;
  await estimate(form);
}

function estimate(form) {
  const description = form.elements.description.value.trim();
  if (!description && !photo) { toast('Take a photo or describe it first', { bad: true }); return undefined; }
  const words = description || 'Estimate this meal.';
  chat = [{ role: 'user', content: photo ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo.split(',')[1] } }, { type: 'text', text: words }] : words }];
  questions = 0;
  askFor = form.id === 'mealForm' && form.elements.per?.value === 'batch' ? PROMPT + BATCH_RULE : PROMPT;
  chatBox(form).replaceChildren();
  return ask(form);
}

function answer(el) {
  const form = formOf(el), input = el.parentElement.querySelector('input'), reply = input.value.trim();
  if (!reply) return undefined;
  el.parentElement.remove();
  bubble(form, 'me', reply);
  chat.push({ role: 'user', content: reply });
  return ask(form);
}

async function ask(form) {
  const buttons = form.querySelectorAll('.estimator .buttons button'), thisChat = chat;
  buttons.forEach(b => { b.disabled = true; });
  const waiting = bubble(form, 'them', 'Working it out…');
  try {
    if (questions >= MAX_QUESTIONS) chat.at(-1).content += '\n\nNo more questions. Give your best estimate now.';
    const reply = await askClaude({ system: askFor, messages: chat, schema: SCHEMA });
    if (thisChat !== chat) return; // the sheet was opened again for another meal meanwhile
    chat.push({ role: 'assistant', content: reply });
    const result = JSON.parse(reply);
    if (result.status === 'question' && result.question && questions < MAX_QUESTIONS) {
      questions++;
      show(waiting, html`<p>${result.question}</p><div class="inline-form"><input type="text" aria-label="Your answer"><button type="button" class="button button--small" data-action="meal-answer">Send</button></div>`);
      waiting.querySelector('input').focus();
      return;
    }
    if (!(result.kcal > 0)) throw new Error('No estimate came back.');
    for (const k of MACROS) form.elements[k].value = Math.round(result[k]);
    if (!form.elements.name.value.trim()) form.elements.name.value = String(result.name).slice(0, 40);
    show(waiting, html`<p><b>${macroText(result)}</b></p><p>${result.breakdown}</p><p>Filled in below. Change anything that looks off.</p>`);
    showPortion(form);
  } catch (e) {
    console.error('Meal estimate failed', e);
    const reason = e instanceof SyntaxError ? "The reply couldn't be read." : e.message;
    if (thisChat === chat) show(waiting, `${reason} You can still type the numbers in below.`);
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
}

// ----- the food sheet -----

const macroFields = (values = {}) => html`<div class="field-pair">${MACROS.map(k => html`<label>${LABELS[k]}<input type="number" name="${k}" min="0" step="any" inputmode="decimal" value="${values[k] ?? ''}"></label>`)}</div>`;

function savedRow(m) {
  return html`<li class="saved"><span><b>${m.name}</b><small>${macroText(m)}</small>${typeof m.left === 'number' ? html`<small class="saved-left">${portionsLeft(m)}</small>` : ''}</span>
    <button type="button" class="round" data-action="edit-meal" data-id="${m.id}" aria-label="Edit ${m.name}">${icon('pencil')}</button>
    <div class="portions">${m.left === 0 ? html`<button type="button" class="button button--quiet button--small" data-action="cook-again" data-id="${m.id}">Cooked another ${m.batch}</button>`
      : [[0.5, '½', 'half a portion'], [1, '1 portion', 'one portion'], [2, '2', 'a double portion']].map(([n, label, spoken]) => html`<button type="button" class="button button--small ${n === 1 ? '' : 'button--quiet'}" data-action="eat" data-id="${m.id}" data-portion="${n}" data-iso="${sheetDay}" aria-label="Log ${spoken} of ${m.name}">${label}</button>`)}</div></li>`;
}

export function openMeal({ iso = todayISO(), entry = null } = {}) {
  editing = entry;
  sheetDay = entry?.date || iso;
  resetEstimate();
  closeDialog('log');
  drawFood();
  openDialog('food').scrollTop = 0;
}

function drawFood() {
  const meals = data.meals || [], often = editing ? [] : frequentMeals(data.food, meals);
  $('foodTitle').textContent = editing ? 'Edit meal' : 'Add a meal';
  show('foodBody', html`
    ${editing ? '' : html`<div class="saved-meals">
      ${meals.length ? html`<ul class="rows">${meals.map(savedRow)}</ul>` : html`<p class="note">Cooking for the week? Save the batch once, then each lunch is one tap.</p>`}
      <button type="button" class="button button--quiet" data-action="meal-prep">${icon('plus')}New meal prep</button></div>`}
    <form id="foodForm" data-submit="food">
      ${editing ? '' : html`<h3>Something else</h3>`}
      ${often.length ? html`<div><p class="label">You log these a lot</p><div class="chips">${often.map((m, i) => html`<button type="button" class="chip" data-action="often" data-index="${i}">${m.name}</button>`)}</div></div>` : ''}
      ${editing ? '' : estimator(false)}
      <label>Name<input type="text" name="name" maxlength="60" placeholder="Chicken and rice" value="${editing?.name || ''}"></label>
      ${macroFields(editing || {})}
      <label>Date<input type="date" name="date" required value="${sheetDay}"></label>
      ${editing ? '' : html`<label class="check"><input type="checkbox" name="keep">Save it to my meals for next time</label>`}
      <button class="button">${editing ? 'Save changes' : 'Log it'}</button></form>`);
}

const readMacros = form => Object.fromEntries(MACROS.map(k => [k, parseFloat(form.elements[k].value)]).filter(([, v]) => v >= 0));

function submitFood(form) {
  const numbers = readMacros(form), name = form.elements.name.value.trim() || 'Meal', date = form.elements.date.value;
  if (!numbers.kcal && !numbers.protein) return toast('Add the energy or protein first', { bad: true });
  closeDialog('food');
  if (editing) {
    return swapEntries('food', [editing], [{ ...noMacros(editing), date, name, kcal: 0, protein: 0, ...numbers }], { message: 'Changes saved' });
  }
  const entry = { date, name, kcal: 0, protein: 0, ...numbers };
  const keep = form.elements.keep.checked && { id: 'm' + Date.now(), name, kcal: 0, protein: 0, ...numbers, left: null };
  return swapEntries('food', [], [entry], {
    message: keep ? `${name} logged and saved` : `${name} logged`,
    also: () => { if (keep) data.meals = [...data.meals, keep]; },
    undoAlso: () => { if (keep) data.meals = data.meals.filter(m => m.id !== keep.id); },
  });
}

// ----- saved meals and meal prep -----

function openPrep(meal = null) {
  editingMeal = meal;
  resetEstimate();
  closeDialog('food');
  $('mealTitle').textContent = meal ? 'Edit saved meal' : 'Meal prep';
  show('mealBody', html`<form id="mealForm" data-submit="meal" data-input="meal">
    <label>Name<input type="text" name="name" maxlength="60" placeholder="Work lunch" required value="${meal?.name || ''}"></label>
    ${meal ? '' : html`<label>How many portions does it make?<input type="number" name="portions" min="1" max="50" step="1" inputmode="numeric" value="5" required></label>
      <fieldset><legend>The numbers below are for</legend><div class="chips">
        <label class="chip"><input type="radio" name="per" value="batch" checked>The whole batch</label><label class="chip"><input type="radio" name="per" value="portion">One portion</label></div></fieldset>
      ${estimator(true)}`}
    ${macroFields(meal || {})}
    ${meal ? html`<label>Portions left (leave empty to not count)<input type="number" name="left" min="0" max="50" step="0.5" inputmode="decimal" value="${meal.left ?? ''}"></label>`
      : html`<p class="note" id="perPortion" aria-live="polite"></p><label class="check"><input type="checkbox" name="counted" checked>Count how many are left</label>`}
    <button class="button">${meal ? 'Save changes' : 'Save meal prep'}</button>
    ${meal ? html`<button type="button" class="link" data-action="delete-meal">Remove from my meals</button>` : ''}</form>`);
  openDialog('meal').scrollTop = 0;
}

function onePortion(form) {
  const totals = readMacros(form);
  return perPortion(totals, form.elements.per?.value === 'batch' ? Number(form.elements.portions.value) : 1);
}

function showPortion(form) {
  const line = form.querySelector('#perPortion');
  if (line) line.textContent = readMacros(form).kcal ? `Each portion: ${macroText(onePortion(form))}.` : '';
}

function submitPrep(form) {
  const numbers = onePortion(form), name = form.elements.name.value.trim();
  if (!numbers.kcal && !numbers.protein) return toast('Add the energy or protein first', { bad: true });
  closeDialog('meal');
  if (editingMeal) {
    const old = editingMeal, left = form.elements.left.value === '' ? null : Number(form.elements.left.value);
    const put = m => { data.meals = data.meals.map(x => (x.id === old.id ? m : x)); };
    return commit(() => put({ ...noMacros(old), kcal: 0, protein: 0, ...numbers, name, left, batch: old.batch || left || 1 }), { message: 'Changes saved', undo: () => put(old) });
  }
  const portions = Math.max(1, Math.round(Number(form.elements.portions.value)) || 1);
  const meal = { id: 'm' + Date.now(), name, kcal: 0, protein: 0, ...numbers, left: form.elements.counted.checked ? portions : null, batch: portions };
  return commit(() => { data.meals = [...(data.meals || []), meal]; }, {
    message: `${name} saved. Log one from Today with a tap`, undo: () => { data.meals = data.meals.filter(m => m.id !== meal.id); },
  });
}

function removeMeal() {
  const gone = editingMeal;
  closeDialog('meal');
  commit(() => { data.meals = data.meals.filter(m => m.id !== gone.id); }, { message: `${gone.name} removed`, undo: () => { data.meals = [...data.meals, gone]; } });
}

function cookAgain(id) {
  const { name, batch } = savedMeal(id);
  const setLeft = left => { data.meals = data.meals.map(m => (m.id === id ? { ...m, left } : m)); };
  commit(() => setLeft(batch), { message: `${batch} more of ${name}`, undo: () => setLeft(0) });
  drawFood();
}

export function installFood() {
  onAction({
    eat: el => eat(el.dataset),
    'edit-eaten': el => openMeal({ entry: eatenOn(el.dataset.iso)[Number(el.dataset.index)] }),
    'delete-eaten': el => {
      const entry = eatenOn(el.dataset.iso)[Number(el.dataset.index)];
      if (entry) swapEntries('food', [entry], [], { message: `${entry.name || 'Meal'} deleted` });
    },
    'meal-prep': () => openPrep(),
    'edit-meal': el => openPrep(savedMeal(el.dataset.id)),
    'delete-meal': removeMeal,
    'cook-again': el => cookAgain(el.dataset.id),
    'meal-photo': el => el.closest('.estimator').querySelector('input[type="file"]').click(),
    'meal-estimate': el => estimate(formOf(el)),
    'meal-answer': answer,
    often: el => {
      const form = formOf(el), meal = frequentMeals(data.food, data.meals)[Number(el.dataset.index)];
      form.elements.name.value = meal.name;
      for (const k of MACROS) form.elements[k].value = meal[k] ?? '';
    },
  });
  onChange({ 'meal-photo': pickPhoto });
  onInput({ meal: showPortion });
  onSubmit({ food: submitFood, meal: submitPrep });
  for (const name of ['food', 'meal']) $('dialog-' + name).addEventListener('close', resetEstimate);
}
