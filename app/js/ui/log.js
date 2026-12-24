// The log menu, and the forms for weight, Muay Thai, cardio and progress photos. Meals and
// gym sessions have their own files.
import { $, html, show } from '../lib/dom.js';
import { onAction, onChange, onSubmit } from '../lib/actions.js';
import { todayISO, formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { blockLabel } from '../core/plan.js';
import { averageWeight } from '../core/nutrition.js';
import { storePhoto, removeImage, imageFor } from '../services/photos.js';
import { deleteCloudPhoto } from '../services/sync.js';
import { commit, openDialog, closeDialog, render } from './app.js';
import { swapEntries, loggedFor } from './entries.js';
import { openGym } from './gym.js';
import { openMeal } from './food.js';
import { flower } from './art.js';
import { toast, bigMoment } from './celebrate.js';

const TITLES = {
  weight: ['Log weight', 'Edit weigh-in'], mt: ['Log Muay Thai', 'Edit Muay Thai'], cardio: ['Log cardio', 'Edit cardio'],
};
let editing = null; // the entry being changed, or null for a new one
let block = null;   // the planned block it belongs to, if any

const number = id => parseFloat($(id).value) || 0;
const text = id => $(id).value.trim();

function openForm(name, { iso = todayISO(), blockName = null, entry = null } = {}) {
  editing = entry;
  block = entry?.block || blockName;
  const form = $(name + 'Form');
  form.reset();
  $(name + 'Title').textContent = TITLES[name][entry ? 1 : 0];
  form.querySelector('input[type="date"]').value = entry?.date || iso;
  const chip = form.querySelector('[data-block-name]');
  if (chip) { chip.hidden = !block; chip.textContent = block ? blockLabel(block) : ''; }
  closeDialog('log');
  openDialog(name);
}

// Saves the form as a new entry, or over the one being edited
function saveForm(name, list, entry, message) {
  const old = editing;
  closeDialog(name);
  swapEntries(list, old ? [old] : [], [{ ...old, ...entry }], { message: old ? 'Changes saved' : message });
}

// ----- Muay Thai and cardio -----

const USUAL_PARTS = {
  'MT — Technique': ['Stretch', 'Technique', 'Padwork'],
  'MT — Sparring/Clinch': ['Stretch', 'Padwork', 'Light sparring', 'Clinch'],
  'MT — Double': ['Stretch', 'Padwork', 'Light sparring'],
};
const partBoxes = () => [...$('mtForm').querySelectorAll('input[type="checkbox"]')];

export function openMt({ parts, minutes, notes, ...options } = {}) {
  openForm('mt', options);
  const { entry } = options;
  const ticked = entry?.components || parts || USUAL_PARTS[options.blockName] || [];
  for (const box of partBoxes()) box.checked = ticked.includes(box.value);
  if (entry || minutes) $('mtDuration').value = entry?.duration ?? minutes;
  if (entry) $('mtIntensity').value = entry.intensity ?? '';
  $('mtNotes').value = entry?.notes || notes || '';
}

function submitMt() {
  const known = partBoxes().map(c => c.value);
  const components = [...partBoxes().filter(c => c.checked).map(c => c.value), ...(editing?.components || []).filter(c => !known.includes(c))];
  saveForm('mt', 'mt', {
    date: $('mtDate').value, duration: number('mtDuration') || 60,
    type: components.join(', ') || 'Mixed class', components,
    intensity: number('mtIntensity') || 7, notes: text('mtNotes'), block,
  }, 'Muay Thai logged');
}

function openCardio(options = {}) {
  openForm('cardio', options);
  const { entry } = options, picker = $('cardioType');
  if (options.blockName) picker.value = 'Easy run';
  if (!entry) return;
  // A type from an older version stays as it was
  if (![...picker.options].some(o => o.value === entry.type)) picker.add(new Option(entry.type));
  picker.value = entry.type;
  $('cardioDuration').value = entry.duration || '';
  $('cardioDistance').value = entry.distance || '';
  $('cardioHr').value = entry.hr || '';
}

function submitCardio() {
  saveForm('cardio', 'cardio', {
    date: $('cardioDate').value, type: $('cardioType').value, duration: number('cardioDuration'),
    distance: number('cardioDistance') || null, hr: number('cardioHr') || null, block,
  }, 'Cardio logged');
}

function openSession(kind, options = {}) {
  if (kind === 'lift') return openGym(options);
  const entry = options.blockName && loggedFor(options.blockName, options.iso)[0];
  return (kind === 'mt' ? openMt : openCardio)({ ...options, entry });
}

// ----- weight -----

const openWeight = entry => {
  openForm('weight', { entry });
  $('weightKg').value = entry ? entry.kg : '';
  $('weightKg').focus();
};

function saveWeight(kg, date, old = null) {
  if (!(kg > 20 && kg < 300)) { toast('Enter your weight in kg', { bad: true }); return false; }
  const today = todayISO(), goal = data.profile.goalWeight, before = averageWeight(data, today);
  closeDialog('weight');
  swapEntries('weights', old ? [old] : [], [{ ...old, kg, date }], { message: old ? 'Changes saved' : `${kg.toFixed(1)} kg logged` });
  if (before !== null && before < goal && averageWeight(data, today) >= goal) {
    bigMoment({ art: flower('full', 'flower--big'), title: 'Goal weight reached', text: `Your 7-day average is ${goal} kg. Set the next goal under More.` });
  }
  return true;
}

// ----- opening something already logged -----

// entry is the log entry, or for the gym the whole session
export function editEntry(list, entry) {
  if (list === 'lifts') openGym({ iso: entry.date, blockName: entry.block, entries: entry.entries });
  else if (list === 'food') openMeal({ entry });
  else if (list === 'weights') openWeight(entry);
  else (list === 'mt' ? openMt : openCardio)({ entry });
}

// ----- photos -----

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

// ----- the menu -----

const MENU = [
  ['log-food', 'bowl', 'Meal'], ['log-session', 'bar', 'Gym', 'lift'], ['log-session', 'glove', 'Muay Thai', 'mt'],
  ['log-session', 'run', 'Cardio', 'run'], ['log-weight', 'scale', 'Weight'], ['log-checkin', 'sun', 'Check-in'],
  ['open-timer', 'timer', 'Round timer'], ['new-technique', 'note', 'Technique'], ['add-photo', 'camera', 'Photo'],
];

export function installLog(icon) {
  show('logMenu', html`${MENU.map(([action, picture, label, kind]) => html`<button data-action="${action}" data-kind="${kind}">${icon(picture)}${label}</button>`)}`);
  onAction({
    'open-log': () => openDialog('log'),
    'log-weight': () => openWeight(null),
    'log-food': el => openMeal({ iso: el.dataset.iso }),
    'log-session': el => openSession(el.dataset.kind),
    'log-block': el => openSession(el.dataset.kind, { iso: el.dataset.iso, blockName: el.dataset.name }),
    'delete-photo': el => deletePhoto(el.dataset.id),
    'add-photo': () => { closeDialog('log'); $('photoInput').click(); },
  });
  onChange({ photo: savePhoto });
  onSubmit({
    weight: () => saveWeight(number('weightKg'), $('weightDate').value, editing),
    'quick-weight': form => { if (saveWeight(parseFloat(form.elements.kg.value), todayISO())) form.reset(); },
    mt: submitMt, cardio: submitCardio,
  });
  $('dialog-day').addEventListener('close', render);
}
