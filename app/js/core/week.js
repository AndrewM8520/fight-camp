// Turns the raw logs into one record per day. Everything that counts sessions, flowers or
// points reads this, so a session logged in detail and also ticked "Done" counts once.
import { blockKind, HABITS } from './plan.js';
import { weekDates } from '../lib/dates.js';

const LOWER_BODY = /squat|deadlift|lunge|leg|calf/i;
const HABIT_KEYS = new Set(HABITS.map(h => h.key));

function emptyDay() {
  return {
    mtBlocks: new Set(), mtUntagged: 0, liftBlocks: new Set(), untaggedLifts: new Set(),
    mt: 0, upper: 0, lower: 0, run: false, cardio: false, rest: false,
    meals: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, weighed: false, habits: new Set(), photo: false, prs: 0,
    checkin: false, russian: 0,
  };
}

function addBlock(day, name) {
  const kind = blockKind(name);
  if (kind === 'lift') day.liftBlocks.add(name);
  if (kind === 'run') day.run = true;
  if (kind === 'mt') {
    day.mtBlocks.add(name);
    if (name === 'MT — Double') day.mtBlocks.add(name + ' (second class)');
  }
}

export function buildLedger(data) {
  const ledger = new Map();
  const on = iso => {
    if (!ledger.has(iso)) ledger.set(iso, emptyDay());
    return ledger.get(iso);
  };

  for (const s of data.mt || []) {
    if (!s.date) continue;
    if (s.block) addBlock(on(s.date), s.block); else on(s.date).mtUntagged++;
  }
  for (const l of data.lifts || []) {
    if (!l.date) continue;
    const day = on(l.date);
    if (l.block) addBlock(day, l.block);
    else day.untaggedLifts.add(LOWER_BODY.test(l.exercise || '') ? 'lower' : 'upper');
    if (l.isPR) day.prs++;
  }
  for (const c of data.cardio || []) {
    if (!c.date) continue;
    if (/run/i.test(c.type || '') || /run/i.test(c.block || '')) on(c.date).run = true;
    else on(c.date).cardio = true;
  }
  for (const [iso, names] of Object.entries(data.blockDone || {})) {
    for (const name of names || []) addBlock(on(iso), name);
  }
  for (const f of data.food || []) {
    if (!f.date) continue;
    const day = on(f.date);
    day.meals++;
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) day[k] += f[k] || 0;
  }
  for (const w of data.weights || []) if (w.date) on(w.date).weighed = true;
  for (const p of data.photos || []) if (p.date) on(p.date).photo = true;
  for (const iso of Object.keys(data.checkins || {})) on(iso).checkin = true;
  for (const [iso, xp] of Object.entries(data.ruStats?.xp || {})) if (xp > 0) on(iso).russian = xp;
  for (const [iso, ticks] of Object.entries(data.habits || {})) {
    if (ticks?._rest) on(iso).rest = true;
    for (const key of Object.keys(ticks || {})) {
      if (ticks[key] && HABIT_KEYS.has(key)) on(iso).habits.add(key);
    }
  }

  for (const day of ledger.values()) {
    day.mt = Math.max(day.mtBlocks.size, day.mtUntagged);
    const blocks = [...day.liftBlocks];
    day.upper = blocks.filter(b => /Upper/i.test(b)).length || (day.untaggedLifts.has('upper') ? 1 : 0);
    day.lower = blocks.filter(b => /Lower/i.test(b)).length || (day.untaggedLifts.has('lower') ? 1 : 0);
  }
  return ledger;
}

export function weekCounts(ledger, monday) {
  const total = { mt: 0, upper: 0, lower: 0, run: 0 };
  for (const iso of weekDates(monday)) {
    const day = ledger.get(iso);
    if (!day) continue;
    total.mt += day.mt;
    total.upper += day.upper;
    total.lower += day.lower;
    total.run += day.run ? 1 : 0;
  }
  return total;
}

export function meets(counts, target) {
  return Object.keys(target).every(k => counts[k] >= target[k]);
}

export function remaining(counts, target) {
  const names = { mt: 'MT', upper: 'upper', lower: 'lower', run: 'run' };
  return Object.keys(target)
    .filter(k => counts[k] < target[k])
    .map(k => `${target[k] - counts[k]} ${names[k]}`);
}
