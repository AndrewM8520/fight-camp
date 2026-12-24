// Flowers, points and armbands. All of it is worked out from the logs and never stored,
// so it can't drift between devices, everything logged before this existed counts, and
// deleting a mistake takes its points back.
import { addDays, weekDates, weekStart } from '../lib/dates.js';
import { HABITS, MINIMUM, FULL } from './plan.js';
import { buildLedger, weekCounts, meets } from './week.js';

export const POINTS = {
  mt: 30, lift: 30, run: 20, cardio: 20, rest: 20,
  meal: 5, mealsPerDay: 4, habit: 5, weighIn: 5, checkin: 5, photo: 10, pr: 25,
  russianPerDay: 20, // at most: a card is 1 to 3 points and a chat message 5
  fullBloom: 20, minimumWeek: 100, fullWeek: 50,
  milestone: 150, // the road to the fight is gone, but what it earned still counts
};

// Early bands come quickly; the last one takes about a year of steady weeks.
// Inspired by the armbands some gyms grade with, but these are the app's own.
export const ARMBANDS = [
  { name: 'White', points: 0, colours: ['jasmine', 'jasmine'] },
  { name: 'Yellow', points: 500, colours: ['yellow', 'yellow'] },
  { name: 'Yellow and white', points: 1500, colours: ['yellow', 'jasmine'] },
  { name: 'Green', points: 3000, colours: ['green', 'green'] },
  { name: 'Green and white', points: 5000, colours: ['green', 'jasmine'] },
  { name: 'Blue', points: 8000, colours: ['blue', 'blue'] },
  { name: 'Blue and white', points: 12000, colours: ['blue', 'jasmine'] },
  { name: 'Brown', points: 17000, colours: ['brown', 'brown'] },
  { name: 'Brown and white', points: 23000, colours: ['brown', 'jasmine'] },
  { name: 'Red', points: 30000, colours: ['red', 'red'] },
];

// The three jobs that make a full day. Rest counts as training, and one missed habit
// doesn't cost you the day.
export function dayJobs(day) {
  if (!day) return { train: false, food: false, habits: false };
  return {
    train: day.rest || day.mt + day.upper + day.lower > 0 || day.run || day.cardio,
    food: day.meals > 0,
    habits: day.habits.size >= HABITS.length - 1,
  };
}

// 'none': nothing tracked. 'open': tracked something. 'full': all three jobs done.
// The morning check-in earns points but doesn't open the flower: that's for doing something.
export function flowerState(day) {
  if (!day) return 'none';
  const jobs = dayJobs(day);
  if (jobs.train && jobs.food && jobs.habits) return 'full';
  return jobs.train || jobs.food || day.habits.size || day.weighed || day.photo || day.russian ? 'open' : 'none';
}

export function dayPoints(day) {
  if (!day) return 0;
  const trained = day.mt + day.upper + day.lower > 0 || day.run || day.cardio;
  return day.mt * POINTS.mt
    + (day.upper + day.lower) * POINTS.lift
    + (day.run ? POINTS.run : 0)
    + (day.cardio ? POINTS.cardio : 0)
    + (day.rest && !trained ? POINTS.rest : 0)
    + Math.min(day.meals, POINTS.mealsPerDay) * POINTS.meal
    + day.habits.size * POINTS.habit
    + (day.weighed ? POINTS.weighIn : 0)
    + (day.checkin ? POINTS.checkin : 0)
    + (day.photo ? POINTS.photo : 0)
    + Math.min(day.russian, POINTS.russianPerDay)
    + day.prs * POINTS.pr
    + (flowerState(day) === 'full' ? POINTS.fullBloom : 0);
}

// What finishing the week's plan adds
function weekBonus(ledger, monday) {
  const counts = weekCounts(ledger, monday);
  return (meets(counts, MINIMUM) ? POINTS.minimumWeek : 0) + (meets(counts, FULL) ? POINTS.fullWeek : 0);
}

export function weekPoints(ledger, monday) {
  return weekDates(monday).reduce((sum, iso) => sum + dayPoints(ledger.get(iso)), weekBonus(ledger, monday));
}

export function armbandFor(points) {
  let level = 0;
  while (level + 1 < ARMBANDS.length && points >= ARMBANDS[level + 1].points) level++;
  const band = ARMBANDS[level];
  const next = ARMBANDS[level + 1] || null;
  return {
    level, band, next,
    toGo: next ? next.points - points : 0,
    progress: next ? (points - band.points) / (next.points - band.points) : 1,
  };
}

// Days in a row with a flower. Today only counts once it has one, so an unfinished day
// never looks like a broken run.
export function currentRun(ledger, today) {
  let day = flowerState(ledger.get(today)) === 'none' ? addDays(today, -1) : today;
  let run = 0;
  while (flowerState(ledger.get(day)) !== 'none') { run++; day = addDays(day, -1); }
  return run;
}

export function summarise(data, today) {
  const ledger = buildLedger(data);
  let points = 0, flowers = 0, fullBlooms = 0;
  const weeks = new Set();
  for (const [iso, day] of ledger) {
    if (iso > today) continue;
    points += dayPoints(day);
    const state = flowerState(day);
    if (state !== 'none') flowers++;
    if (state === 'full') fullBlooms++;
    weeks.add(weekStart(iso));
  }
  for (const monday of weeks) points += weekBonus(ledger, monday);
  points += Object.keys(data.roadmap?.done || {}).length * POINTS.milestone;
  return {
    ledger, points, flowers, fullBlooms,
    run: currentRun(ledger, today),
    armband: armbandFor(points),
    todayState: flowerState(ledger.get(today)),
    todayJobs: dayJobs(ledger.get(today)),
  };
}
