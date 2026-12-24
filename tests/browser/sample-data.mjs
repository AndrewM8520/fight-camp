// Made-up data in the shape the first version of the app saved, relative to a fixed day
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
