// The training week. Block names are saved in the logs, so treat them as ids: renaming
// one would orphan the sessions already logged under it. Class times and other notes are
// personal, so they're edited in the app (More, My week) and saved with your data.
import { weekday, weekStart } from '../lib/dates.js';

const rest = detail => ({ name: 'Rest', kind: 'rest', detail });

// Index 0 is Sunday, to match Date.getDay()
export const FULL_WEEK = [
  [rest('Full rest.')],
  [rest('Mobility if you feel like it.')],
  [{ name: 'Upper A', kind: 'lift', detail: 'About 40 minutes, push lean.' }],
  [{ name: 'MT — Technique', kind: 'mt', detail: 'Fundamentals or an all-levels class.' }],
  [{ name: 'MT — Sparring/Clinch', kind: 'mt', detail: "Don't skip the clinch." }],
  [
    { name: 'Lower', kind: 'lift', detail: 'Moderate lower lift.' },
    { name: 'Easy Run', kind: 'run', detail: 'A pace you could talk at. Space it from the lift.' },
  ],
  [
    { name: 'MT — Double', kind: 'mt', detail: 'Two classes back to back.' },
    { name: 'Upper B', kind: 'lift', detail: 'Pull lean, early afternoon after food.' },
  ],
];

export const MINIMUM_WEEK = [
  [rest('Full rest.')],
  [rest('Busy week. Rest up.')],
  [{ name: 'Upper A', kind: 'lift', detail: 'Short version is fine: bench, row, face pulls, 30 minutes.' }],
  [{ name: 'MT — Technique', kind: 'mt', detail: 'Session 1 of 3.' }],
  [{ name: 'MT — Sparring/Clinch', kind: 'mt', detail: 'Session 2 of 3.' }],
  [{ name: 'Lower', kind: 'lift', detail: 'Squat and Romanian deadlift, 30 minutes. The run is optional.' }],
  [{ name: 'MT — Sat class', kind: 'mt', detail: 'Session 3 of 3. One class is enough this week.' }],
];

// Weekly session targets
export const MINIMUM = { mt: 3, upper: 1, lower: 1, run: 0 };
export const FULL = { mt: 4, upper: 2, lower: 1, run: 1 };

export const HABITS = [
  { key: 'teethAM', icon: 'sun', label: 'Brush AM' },
  { key: 'teethPM', icon: 'moon', label: 'Brush PM' },
  { key: 'creatine', icon: 'scoop', label: 'Creatine' },
  { key: 'russian', icon: 'ya', label: 'Russian' },
];

export const PLANNED_BLOCKS = [...new Set(FULL_WEEK.flat().filter(b => b.kind !== 'rest').map(b => b.name))];

export function isBusyWeek(data, iso) { return !!data.busyWeek && data.busyWeek === weekStart(iso); }

export function blocksFor(data, iso) {
  const week = isBusyWeek(data, iso) ? MINIMUM_WEEK : FULL_WEEK;
  return week[weekday(iso)].map(b => ({ ...b, detail: data.planNotes?.[b.name] || b.detail }));
}

export function blockKind(name) {
  if (/^Upper|^Lower$/.test(name)) return 'lift';
  if (/^MT/.test(name)) return 'mt';
  if (/Run/i.test(name)) return 'run';
  return 'rest';
}

// 'MT — Technique' is the saved id; on screen it reads 'MT Technique'
export function blockLabel(name) { return name.replace(' — ', ' '); }
