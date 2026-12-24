import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, flowerState, armbandFor, ARMBANDS, POINTS } from '../../app/js/core/game.js';
import { buildLedger } from '../../app/js/core/week.js';
import { addDays } from '../../app/js/lib/dates.js';

const TODAY = '2026-11-19';
const stateOf = data => flowerState(buildLedger(data).get(TODAY));
const habits = { teethAM: true, teethPM: true, creatine: true };
const meal = { date: TODAY, name: 'Oats', kcal: 500, protein: 30 };

test('one tracked thing opens the flower; training, food and habits make a full bloom', () => {
  assert.equal(stateOf({}), 'none');
  assert.equal(stateOf({ weights: [{ date: TODAY, kg: 72 }] }), 'open');
  assert.equal(stateOf({ habits: { [TODAY]: { teethAM: true } } }), 'open');
  const full = { habits: { [TODAY]: habits }, food: [meal], blockDone: { [TODAY]: ['Upper A'] } };
  assert.equal(stateOf(full), 'full');
  assert.equal(stateOf({ ...full, blockDone: {} }), 'open');
});

test('a rest day can be a full bloom', () => {
  assert.equal(stateOf({ habits: { [TODAY]: { ...habits, _rest: true } }, food: [meal] }), 'full');
});

test('un-ticking the only habit closes the flower again', () => {
  assert.equal(stateOf({ habits: { [TODAY]: { teethAM: false } } }), 'none');
});

test('a habit the app no longer shows is worth nothing', () => {
  const data = { habits: { [TODAY]: { oldHabit: true } } };
  assert.equal(stateOf(data), 'none');
  assert.equal(summarise(data, TODAY).points, 0);
});

test('a missed day costs nothing', () => {
  const data = { habits: { [addDays(TODAY, -5)]: habits }, food: [{ ...meal, date: addDays(TODAY, -5) }] };
  const then = summarise(data, addDays(TODAY, -5)), now = summarise(data, TODAY);
  assert.equal(now.points, then.points);
  assert.equal(now.flowers, then.flowers);
});

test('going for a run on a day marked as rest never lowers your points', () => {
  const data = { habits: { [TODAY]: { _rest: true } } };
  const resting = summarise(data, TODAY).points;
  assert.ok(summarise({ ...data, blockDone: { [TODAY]: ['Easy Run'] } }, TODAY).points >= resting);
});

test('only four meals a day earn points', () => {
  const food = Array.from({ length: 9 }, () => meal);
  assert.equal(summarise({ food }, TODAY).points, POINTS.meal * POINTS.mealsPerDay);
});

test('a finished week pays its bonus once', () => {
  const minimum = { '2026-11-17': ['Upper A'], '2026-11-18': ['MT — Technique'], '2026-11-19': ['MT — Sparring/Clinch'], '2026-11-20': ['Lower'], '2026-11-21': ['MT — Sat class'] };
  assert.equal(summarise({ blockDone: minimum }, '2026-11-22').points, 5 * 30 + POINTS.minimumWeek);
});

test('today only counts towards the run once it has a flower', () => {
  const data = { habits: Object.fromEntries([1, 2, 3].map(n => [addDays(TODAY, -n), { creatine: true }])) };
  assert.equal(summarise(data, TODAY).run, 3);
  data.habits[TODAY] = { creatine: true };
  assert.equal(summarise(data, TODAY).run, 4);
  assert.equal(summarise(data, addDays(TODAY, 2)).run, 0);
});

test('armbands go up in order and stop at the last one', () => {
  assert.ok(ARMBANDS.every((b, i) => i === 0 || b.points > ARMBANDS[i - 1].points));
  assert.equal(armbandFor(0).band.name, 'White');
  assert.equal(armbandFor(499).toGo, 1);
  assert.equal(armbandFor(500).band.name, 'Yellow');
  assert.deepEqual([armbandFor(99999).next, armbandFor(99999).progress], [null, 1]);
});

test('milestones reached before the road went still count', () => {
  assert.equal(summarise({ roadmap: { done: { spar1: '2026-08-13' } } }, TODAY).points, POINTS.milestone);
});
