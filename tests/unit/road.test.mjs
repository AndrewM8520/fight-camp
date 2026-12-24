import test from 'node:test';
import assert from 'node:assert/strict';
import { milestones, measure, tickMilestones, recheckGoals, best5k, formatMinutes, sparringDays, averageWeight } from '../../app/js/core/road.js';
import { addDays } from '../../app/js/lib/dates.js';

const TODAY = '2026-11-19';
const profile = { goalWeight: 78, benchGoal: 60 };
const find = id => milestones(profile).find(m => m.id === id);
const bench = (weight, daysAgo) => ({ exercise: 'Bench press', weight, date: addDays(TODAY, -daysAgo) });

test('milestones you had already passed are ticked quietly, later ones celebrate', () => {
  const data = { profile, lifts: [bench(56, 1)] };
  assert.deepEqual(tickMilestones(data, TODAY).celebrate, []);
  assert.equal(data.roadmap.done.bench55, TODAY);
  data.lifts.push(bench(60, 0));
  assert.deepEqual(tickMilestones(data, TODAY).celebrate.map(m => m.id), ['bench60']);
  assert.deepEqual(tickMilestones(data, TODAY), { changed: false, celebrate: [] });
});

test('undoing the log that reached a milestone un-ticks it, but older ones stay', () => {
  const data = { profile, lifts: [bench(60, 0)], roadmap: { seeded: '2026-10-01', done: { bench55: '2026-10-20' } } };
  tickMilestones(data, TODAY);
  assert.ok(data.roadmap.done.bench60);
  data.lifts = [];
  assert.equal(tickMilestones(data, TODAY).changed, true);
  assert.deepEqual(data.roadmap.done, { bench55: '2026-10-20' });
});

test('milestones follow the goals you set, and un-tick if a goal moves out of reach', () => {
  const data = { profile: { ...profile }, lifts: [bench(60, 0)] };
  tickMilestones(data, TODAY);
  assert.ok(data.roadmap.done.bench60);
  data.profile.benchGoal = 80;
  recheckGoals(data, TODAY);
  assert.deepEqual(Object.keys(data.roadmap.done), []);
  assert.equal(milestones(data.profile).find(m => m.id === 'bench60').name, 'Bench 80 kg');
});

test('the projection comes from your own recent rate', () => {
  const data = { profile, lifts: [bench(50, 28), bench(54, 0)] };
  const { label, note } = measure(find('bench60'), data, TODAY);
  assert.equal(label, '54 of 60 kg');
  assert.equal(note, 'Around 31 Dec at 1 kg a week'); // 6 kg to go at 1 kg a week
});

test('no progress gives advice, not a made-up date', () => {
  const data = { profile, lifts: [bench(50, 60), bench(50, 0)] };
  assert.equal(measure(find('bench60'), data, TODAY).note, 'No bench PR in the last 8 weeks');
});

test('sparring counts days, however it was logged', () => {
  const day = addDays(TODAY, -2);
  const data = { mt: [{ date: day, components: ['Light sparring'] }, { date: day, type: 'Hard sparring' }, { date: TODAY, components: ['Padwork'] }], blockDone: { [day]: ['MT — Sparring/Clinch'] } };
  assert.equal(sparringDays(data, TODAY), 1);
});

test('a longer run counts as a 5K at the same pace, a short one never does', () => {
  assert.equal(best5k({ cardio: [{ type: 'Easy run', distance: 10, duration: 50 }] }), 25);
  assert.equal(best5k({ cardio: [{ type: '5K run', duration: 24 }] }), 24);
  assert.equal(best5k({ cardio: [{ type: 'Easy run', distance: 3, duration: 12 }, { type: 'Cycling', distance: 20, duration: 40 }] }), null);
  assert.equal(formatMinutes(23.999), '24:00');
});

test('bodyweight is a 7-day average', () => {
  const weights = [{ date: addDays(TODAY, -20), kg: 60 }, { date: addDays(TODAY, -3), kg: 72 }, { date: TODAY, kg: 74 }];
  assert.equal(averageWeight({ weights }, TODAY), 73);
});
