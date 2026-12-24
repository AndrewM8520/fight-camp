// Toasts, falling petals and the armband moment
import { $, html, show } from '../lib/dom.js';
import { armband, flower } from './art.js';

let toastTimer = null, undoAction = null;
const TOAST_MS = 2600, UNDO_MS = 6000;

export function toast(message, { bad = false, undo = null, art = '' } = {}) {
  const el = $('toast');
  undoAction = undo;
  show(el, html`${art}<span>${message}</span>${undo ? html`<button type="button" data-action="undo">Undo</button>` : ''}`);
  el.classList.toggle('toast--bad', bad);
  // An open dialog covers everything else on the page. Showing the toast as a popover puts
  // it on top, and it has to be re-opened to get above a dialog that opened later.
  if (el.showPopover) {
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  }
  el.classList.add('toast--shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? UNDO_MS : TOAST_MS);
}

function hideToast() {
  $('toast').classList.remove('toast--shown');
  undoAction = null;
  setTimeout(() => {
    const el = $('toast');
    if (el.hidePopover && el.matches(':popover-open') && !el.classList.contains('toast--shown')) el.hidePopover();
  }, 250);
}

export function runUndo() {
  const undo = undoAction;
  hideToast();
  undo?.();
}

// Rewards often arrive together, so they take turns
let queue = Promise.resolve();
export function toastEach(messages) {
  for (const m of messages) {
    queue = queue.then(() => { toast(m); return new Promise(r => setTimeout(r, 1500)); });
  }
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function dropPetals(count = 18) {
  if (calm()) return;
  const layer = document.createElement('div');
  layer.className = 'petal-fall';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const petal = document.createElement('i');
    petal.className = `petal petal--${['marigold', 'pink', 'jasmine'][i % 3]}`;
    const set = (name, value) => petal.style.setProperty(name, value);
    set('--x', Math.random() * 100 + 'vw');
    set('--drift', (Math.random() * 80 - 40) + 'px');
    set('--turn', (Math.random() * 540 - 270) + 'deg');
    set('--delay', Math.random() * 0.5 + 's');
    set('--time', 1.6 + Math.random() * 1.2 + 's');
    layer.append(petal);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3600);
}

// The big moment, kept for a new armband, a PR or a milestone
export function bigMoment({ art, title, text }) {
  show('momentArt', art);
  $('momentTitle').textContent = title;
  $('momentText').textContent = text;
  const dialog = $('dialog-moment');
  if (!dialog.open) dialog.showModal();
  dropPetals(30);
}

export const newArmband = (band, next) => bigMoment({
  art: armband(band.colours, 'armband--big'),
  title: `${band.name} armband`,
  text: next ? `You've earned it. ${next.name} comes at ${next.points.toLocaleString()} points.` : "That's the last one. Wear it into the ring.",
});

export const milestoneReached = name => bigMoment({ art: flower('full', 'flower--big'), title: name, text: 'Milestone done. One step closer to the fight.' });
