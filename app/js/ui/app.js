// Which screen is showing, and commit(): the one way a tap changes your data.
import { $ } from '../lib/dom.js';
import { todayISO } from '../lib/dates.js';
import { data, save } from '../services/store.js';
import { summarise } from '../core/game.js';
import { tickMilestones } from '../core/road.js';
import { flower } from './art.js';
import { toast, dropPetals, newArmband, milestoneReached } from './celebrate.js';

const views = new Map();
const extras = [];
let current = 'today';

export function addView(name, draw) { views.set(name, draw); }
export function onRender(draw) { extras.push(draw); }

// One broken section shouldn't take the whole app down with it
export function guarded(name, fn) {
  try { fn(); } catch (e) { console.error(`Could not draw ${name}`, e); }
}

export function render() {
  const summary = summarise(data, todayISO());
  guarded(current, () => views.get(current)(summary));
  extras.forEach(draw => guarded('an open sheet', () => draw(summary)));
}

export function go(name) {
  if (!views.has(name)) return;
  current = name;
  for (const section of document.querySelectorAll('.view')) section.hidden = section.id !== 'view-' + name;
  for (const tab of document.querySelectorAll('.tabs [data-view]')) {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  render();
}

export const currentView = () => current;

export function openDialog(name) { const d = $('dialog-' + name); if (!d.open) d.showModal(); return d; }
export function closeDialog(name) { $('dialog-' + name).close(); }

// Change the data, save, redraw, and reward whatever the change earned
export function commit(change, { message = '', undo = null, quiet = false } = {}) {
  const today = todayISO();
  const before = summarise(data, today);
  change();
  const { celebrate } = tickMilestones(data, today);
  save();
  const after = summarise(data, today);
  render();
  if (quiet) return;

  const gained = after.points - before.points;
  // The garland is often scrolled out of sight, so the message carries the new flower
  const bloomed = gained > 0 && after.todayState !== before.todayState && after.todayState;
  const text = [message, bloomed === 'open' && "Today's flower is open", bloomed === 'full' && 'Full bloom', gained > 0 && `+${gained} points`].filter(Boolean).join('. ');
  if (text) toast(text, { undo: undo && (() => commit(undo, { message: 'Undone' })), art: bloomed ? flower(bloomed) : '' });
  if (gained <= 0) return;

  if (bloomed) dropPetals(bloomed === 'full' ? 30 : 16);
  if (after.armband.level > before.armband.level) newArmband(after.armband.band, after.armband.next);
  else if (celebrate.length) milestoneReached(celebrate[celebrate.length - 1].name);
}
