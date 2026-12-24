// Gym sessions. Each exercise in a session is one entry in data.lifts:
//   { exercise, date, block, isPR, weight, sets: [{ kg, reps }] }
// weight is the heaviest set. Lifts logged before sets existed only have the weight.
export const TEMPLATES = {
  'Upper A': ['Bench press', 'Barbell row', 'Overhead press'],
  'Upper B': ['Pull-up (BW + added)', 'Incline DB press', 'Bicep curl'],
  Lower: ['Squat', 'Romanian deadlift'],
};
export const EXERCISES = [
  'Bench press', 'Overhead press', 'Incline DB press', 'Barbell row', 'Pull-up (BW + added)', 'Dip (BW + added)',
  'Lat pulldown', 'Squat', 'Deadlift', 'Romanian deadlift', 'Leg press', 'Lunge', 'Calf raise',
  'Bicep curl', 'Tricep pushdown', 'Lateral raise', 'Face pull', 'Push-up',
];
const DEFAULT_SETS = 3;

const round = n => Math.round(n * 100) / 100;
const number = x => { const n = parseFloat(x); return Number.isFinite(n) && n >= 0 ? n : null; };
export const isBodyweight = exercise => /\(BW|push-up|press-up|sit-up|plank/i.test(exercise);
const kgLabel = (exercise, kg) => (kg ? `${isBodyweight(exercise) ? '+' : ''}${kg} kg` : 'Bodyweight');

export function bestLift(data, exercise, upTo = '9999') {
  const lifts = (data.lifts || []).filter(l => l.exercise === exercise && l.date && l.date <= upTo);
  return lifts.length ? Math.max(...lifts.map(l => l.weight)) : null;
}

// Newest first: [{ date, block, entries }]
export function sessions(lifts) {
  const found = new Map();
  for (const l of lifts || []) {
    if (!l.date) continue;
    const key = `${l.date}|${l.block || ''}`;
    if (!found.has(key)) found.set(key, { date: l.date, block: l.block || null, entries: [] });
    found.get(key).entries.push(l);
  }
  return [...found.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// One exercise over time, oldest first, one record per day
export function historyOf(lifts, exercise) {
  const days = new Map();
  for (const l of lifts || []) {
    if (l.exercise !== exercise || !l.date) continue;
    const day = days.get(l.date);
    if (!day) days.set(l.date, { exercise, date: l.date, block: l.block || null, weight: l.weight, sets: [...(l.sets || [])] });
    else { day.weight = Math.max(day.weight, l.weight); day.sets.push(...(l.sets || [])); }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const lastTime = (lifts, exercise, before) => historyOf(lifts, exercise).filter(d => d.date < before).at(-1) || null;

// '55 kg × 8, 8, 7', with a new part each time the weight changes
export function describeSets({ exercise, weight, sets }) {
  if (!sets?.length) return `${kgLabel(exercise, weight)} top set`;
  const parts = [];
  for (const { kg, reps } of sets) {
    if (parts.at(-1)?.kg === kg) parts.at(-1).reps.push(reps);
    else parts.push({ kg, reps: [reps] });
  }
  return parts.map(p => `${kgLabel(exercise, p.kg)} × ${p.reps.join(', ')}`).join(', then ');
}

const repsAtTop = day => day.sets.filter(s => s.kg === day.weight).reduce((sum, s) => sum + s.reps, 0);
const signed = (n, unit) => `${n > 0 ? '+' : '−'}${Math.abs(n)} ${unit}`;

// How a day compares with the one before: by weight first, then by reps at that weight
export function change(day, before) {
  if (!before) return { text: 'First time', way: 'same' };
  const kg = round(day.weight - before.weight);
  if (kg) return { text: signed(kg, 'kg'), way: kg > 0 ? 'up' : 'down' };
  if (!day.sets?.length || !before.sets?.length) return { text: 'Same weight', way: 'same' };
  const reps = repsAtTop(day) - repsAtTop(before);
  if (!reps) return { text: 'Same as last time', way: 'same' };
  return { text: signed(reps, Math.abs(reps) === 1 ? 'rep' : 'reps'), way: reps > 0 ? 'up' : 'down' };
}

const blanks = n => Array.from({ length: n }, () => ({ kg: '', reps: '' }));
export const blankExercise = (lifts, exercise, date) => ({ exercise, sets: blanks(lastTime(lifts, exercise, date)?.sets.length || DEFAULT_SETS) });

// What to do today: the same exercises as the last time you did this block. If that was
// logged before sets existed it may only be the main lift, so the usual ones are added.
export function planSession(lifts, block, date) {
  const last = sessions(lifts).find(s => s.block === block && s.date < date);
  const did = last ? last.entries.map(e => e.exercise) : [];
  const usual = TEMPLATES[block] || [];
  const names = last?.entries.some(e => e.sets?.length) ? did : [...usual, ...did];
  return [...new Set(names)].map(name => blankExercise(lifts, name, date));
}

// The grey numbers in set i: what you did in that set last time
export function hint(last, i) {
  if (!last) return { kg: null, reps: null };
  if (!last.sets.length) return { kg: last.weight, reps: null };
  return last.sets[Math.min(i, last.sets.length - 1)];
}

// Turns a filled-in session into log entries. Only sets with reps count, and a weight left
// blank means the grey one. `lifts` is everything else already logged, to spot a PR.
export function sessionEntries({ date, block, exercises }, lifts) {
  const entries = [], noWeight = [];
  const add = (exercise, weight, sets) => {
    const best = bestLift({ lifts }, exercise, date);
    entries.push({ exercise, weight, date, block, isPR: best === null || weight > best, ...(sets ? { sets } : {}) });
  };
  for (const { exercise, sets: typed, topOnly } of exercises) {
    const last = lastTime(lifts, exercise, date);
    const sets = typed.map((s, i) => ({ kg: number(s.kg) ?? hint(last, i).kg ?? (isBodyweight(exercise) ? 0 : null), reps: number(s.reps) })).filter(s => s.reps);
    if (sets.some(s => s.kg === null)) noWeight.push(exercise);
    else if (sets.length) add(exercise, Math.max(...sets.map(s => s.kg)), sets);
    // An old entry with just a weight stays one until you give it reps
    else if (topOnly && number(typed[0]?.kg) !== null) add(exercise, number(typed[0].kg));
  }
  return { entries, noWeight };
}

// Exercises that beat an earlier best, biggest jump first. A first go isn't one.
export function newBests(entries, lifts) {
  return entries.map(e => ({ exercise: e.exercise, weight: e.weight, best: bestLift({ lifts }, e.exercise, e.date) }))
    .filter(e => e.best !== null && e.weight > e.best)
    .map(e => ({ ...e, up: round(e.weight - e.best) }))
    .sort((a, b) => b.up - a.up);
}

// Exercises you've logged, the most recent first
export const loggedExercises = lifts => [...new Set((lifts || []).map(l => l.exercise).filter(Boolean))];
