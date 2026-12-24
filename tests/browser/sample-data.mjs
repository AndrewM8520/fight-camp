// Made-up data, relative to a fixed day. sampleData() is the shape the first version of the
// app saved. recentData() adds what later versions save on top of it.
import { addDays, weekday } from '../../app/js/lib/dates.js';

export const TODAY = '2026-11-19'; // a Thursday
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAPAAAP+4HAAAACwAAAAAAQABAAACAkQBADs=';

export function sampleData() {
  const d = {
    profile: { height: 180, age: 20, goalWeight: 78, benchGoal: 60, sex: 'M' },
    weights: [], measurements: [], photos: [{ id: 'p1', date: addDays(TODAY, -4), src: PIXEL }],
    lifts: [], cardio: [], mt: [], food: [], habits: {}, blockDone: {},
    studyTasks: { '2026-06-01': { maths: true } },
    assessments: [
      { id: 'a4', subject: 'Physics', type: 'Final exam', weight: 40, due: '2026-06-16' },
      { id: 'x1', subject: 'Interclub', type: '', due: addDays(TODAY, 16), time: '10:00 am' },
    ],
    roadmap: { fightDate: '2027-12-01', done: { spar1: '2026-08-13', bench55: '2026-10-20' }, dates: {}, seeded: '2026-10-01' },
    ruStats: { streak: 6, longestStreak: 12, lastPracticeISO: addDays(TODAY, -1), freezes: 1, xp: { [addDays(TODAY, -1)]: 32 }, totalXP: 640, alphabetSeen: {}, chatTurns: {}, achievements: { firstStep: '2026-09-01', streak3: '2026-09-03', xp100: '2026-09-04', streak7: '2026-09-08' }, missionState: {} },
    lastOpenISO: addDays(TODAY, -1),
  };
  for (let i = 100; i >= 1; i--) {
    const iso = addDays(TODAY, -i), dow = weekday(iso);
    if (i % 11 === 0) continue; // a few days with nothing logged
    d.habits[iso] = { teethAM: true, teethPM: i % 3 !== 0, creatine: i % 4 !== 0, russian: i % 2 === 0, oldHabit: i % 30 === 0 };
    if (dow === 0) d.habits[iso]._rest = true;
    if (i % 2) d.weights.push({ kg: Math.round((71 + (100 - i) * 0.028 + Math.sin(i * 1.7) * 0.5) * 10) / 10, date: iso });
    if (i < 45 && i % 5) for (const [name, kcal, protein] of [['Oats and whey', 520, 38], ['Chicken and rice', 780, 55], ['Beef stir-fry', 820, 52]]) d.food.unshift({ date: iso, name, kcal, protein });
    if (dow === 2) d.lifts.unshift({ exercise: 'Bench press', weight: 50 + Math.floor((100 - i) / 20) * 1.25, date: iso, block: 'Upper A', isPR: i % 20 < 7 });
    if (dow === 5) { d.blockDone[iso] = ['Lower']; if (i % 3) d.cardio.unshift({ date: iso, type: '5K run', duration: 24.6 - (100 - i) * 0.01, distance: 5, hr: 158, block: 'Easy Run' }); }
    if (dow === 3 || dow === 4 || dow === 6) d.mt.unshift({ date: iso, duration: 60, type: 'Padwork, Clinch', components: dow === 4 ? ['Padwork', 'Light sparring', 'Clinch'] : ['Technique', 'Padwork'], intensity: 7, notes: 'Teep and cross.', block: { 3: 'MT — Technique', 4: 'MT — Sparring/Clinch', 6: 'MT — Double' }[dow] });
  }
  // Logging a planned session from its block ticks the block too
  for (const { date, block } of [...d.lifts, ...d.mt, ...d.cardio]) d.blockDone[date] = [...new Set([...(d.blockDone[date] || []), block])];
  return d;
}

const PLATES = { 'Bench press': 52.5, 'Barbell row': 45, 'Overhead press': 30, Squat: 70, 'Romanian deadlift': 60 };
const gymDay = (date, block, exercises, step) => exercises.map(exercise => {
  const kg = PLATES[exercise] + step * 1.25;
  return { exercise, weight: kg, date, block, isPR: true, sets: [8, 8, step % 2 ? 8 : 6].map(reps => ({ kg, reps })) };
});

export function recentData() {
  const d = { ...sampleData(), introSeen: true };
  // The last six weeks have whole sessions, with the reps of every set
  const whole = [6, 5, 4, 3, 2, 1].flatMap((week, step) => {
    const tuesday = addDays(TODAY, 5 - 7 * week);
    return [...gymDay(tuesday, 'Upper A', ['Bench press', 'Barbell row', 'Overhead press'], step), ...gymDay(addDays(tuesday, 3), 'Lower', ['Squat', 'Romanian deadlift'], step)];
  }).filter(l => l.date < TODAY);
  const days = new Set(whole.map(l => l.date));
  d.lifts = [...whole, ...d.lifts.filter(l => !days.has(l.date))].sort((a, b) => b.date.localeCompare(a.date));
  for (const { date, block } of whole) d.blockDone[date] = [...new Set([...(d.blockDone[date] || []), block])];
  d.meals = [
    { id: 'm1', name: 'Work lunch', kcal: 640, protein: 48, carbs: 68, fat: 18, left: 3, batch: 5 },
    { id: 'm2', name: 'Oats and whey', kcal: 520, protein: 38, carbs: 62, fat: 11, left: null, batch: 1 },
    { id: 'm3', name: 'Chilli', kcal: 590, protein: 44, carbs: 51, fat: 21, left: 0, batch: 6 },
  ];
  d.food.unshift({ date: TODAY, name: 'Oats and whey', kcal: 520, protein: 38, carbs: 62, fat: 11, mealId: 'm2', portion: 1 });
  d.checkins = Object.fromEntries(Array.from({ length: 24 }, (_, i) => i + 1).filter(i => i % 9).map(i => {
    const sleep = [7.5, 6, 8, 7, 5.5, 8.5, 7][i % 7];
    return [addDays(TODAY, -i), { sleep, feel: sleep >= 8 ? 5 : sleep >= 7 ? 4 : 2, sore: i % 3 ? [] : [['Shins', 'Calves'], ['Shoulders']][i % 2] }];
  }));
  d.checkins[TODAY] = { sleep: 7.5, feel: 4, sore: ['Shins'] };
  d.techniques = [
    { id: 't1', name: 'Switch kick', tag: 'Kicks', note: 'Small switch, hands stay up. Land back in stance.' },
    { id: 't2', name: 'Long guard', tag: 'Defence', note: 'Lead arm straight, chin behind the shoulder.' },
    { id: 't3', name: 'Teep to the hip', tag: 'Teeps', note: 'Chamber higher than feels natural.' },
  ];
  return d;
}
