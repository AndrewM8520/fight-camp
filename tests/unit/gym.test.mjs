import test from 'node:test';
import assert from 'node:assert/strict';
import { sessions, historyOf, describeSets, change, planSession, sessionEntries, newBests, hint, lastTime } from '../../app/js/core/gym.js';

const lift = (exercise, date, sets, block = 'Upper A') => ({ exercise, date, block, weight: Math.max(...sets.map(s => s[0])), sets: sets.map(([kg, reps]) => ({ kg, reps })) });
const old = (exercise, date, weight, block = 'Upper A') => ({ exercise, date, block, weight }); // before sets were logged
const LAST = [lift('Bench press', '2026-11-10', [[55, 8], [55, 8], [55, 7]]), lift('Barbell row', '2026-11-10', [[50, 10]])];
const typed = (exercise, ...sets) => ({ exercise, sets: sets.map(([kg, reps]) => ({ kg, reps })) });
const save = (...exercises) => sessionEntries({ date: '2026-11-17', block: 'Upper A', exercises }, LAST);

test('sets are written the way you would say them', () => {
  assert.equal(describeSets(LAST[0]), '55 kg × 8, 8, 7');
  assert.equal(describeSets(lift('Squat', '2026-11-13', [[60, 5], [70, 5], [70, 4]])), '60 kg × 5, then 70 kg × 5, 4');
  assert.equal(describeSets(lift('Pull-up (BW + added)', '2026-11-13', [[0, 9], [5, 6]])), 'Bodyweight × 9, then +5 kg × 6');
  assert.equal(describeSets(old('Bench press', '2026-11-03', 52.5)), '52.5 kg top set');
});

test('progress is weight first, then reps at the same weight', () => {
  const day = (...sets) => historyOf([lift('Bench press', '2026-11-17', sets)], 'Bench press')[0], before = historyOf(LAST, 'Bench press')[0];
  assert.deepEqual(change(day([57.5, 5]), before), { text: '+2.5 kg', way: 'up' });
  assert.deepEqual(change(day([55, 8], [55, 8], [55, 8]), before), { text: '+1 rep', way: 'up' });
  assert.deepEqual(change(day([55, 8], [55, 8], [55, 7]), before), { text: 'Same as last time', way: 'same' });
  assert.deepEqual(change(day([50, 12]), before), { text: '−5 kg', way: 'down' });
  assert.equal(change(historyOf([old('Bench press', '2026-11-03', 55)], 'Bench press')[0], before).text, 'Same weight');
  assert.equal(change(before, undefined).text, 'First time');
});

test('a session starts from the last one of the same kind', () => {
  assert.deepEqual(planSession(LAST, 'Upper A', '2026-11-17').map(e => [e.exercise, e.sets.length]), [['Bench press', 3], ['Barbell row', 1]]);
  // Before sets, often only the main lift was logged, so the usual exercises come back
  assert.deepEqual(planSession([old('Face pull', '2026-11-10', 15)], 'Upper A', '2026-11-17').map(e => e.exercise), ['Bench press', 'Barbell row', 'Overhead press', 'Face pull']);
  assert.deepEqual(planSession([], 'Lower', '2026-11-17').map(e => e.exercise), ['Squat', 'Romanian deadlift']);
  assert.deepEqual(planSession([], null, '2026-11-17'), []);
});

test('a blank weight means last time, and a set without reps is not saved', () => {
  const { entries } = save(typed('Bench press', ['', '8'], ['57.5', '5'], ['60', '']), typed('Barbell row', ['', '']));
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0], { exercise: 'Bench press', weight: 57.5, date: '2026-11-17', block: 'Upper A', isPR: true, sets: [{ kg: 55, reps: 8 }, { kg: 57.5, reps: 5 }] });
});

test('a new exercise needs a weight, unless it is bodyweight', () => {
  assert.deepEqual(save(typed('Leg press', ['', '10'])), { entries: [], noWeight: ['Leg press'] });
  assert.equal(save(typed('Push-up', ['', '20'])).entries[0].weight, 0);
});

test('a PR beats an earlier best; the first time only sets one', () => {
  const { entries } = save(typed('Bench press', ['57.5', '5']), typed('Barbell row', ['55', '8']), typed('Squat', ['60', '5']));
  assert.deepEqual(newBests(entries, LAST).map(b => [b.exercise, b.up]), [['Barbell row', 5], ['Bench press', 2.5]]);
  assert.ok(entries.every(e => e.isPR));
  assert.equal(save(typed('Bench press', ['55', '9'])).entries[0].isPR, false);
});

test('lifts are grouped into sessions, newest first, and two logs of one exercise in a day are one point', () => {
  const lifts = [old('Bench press', '2026-11-17', 50), old('Bench press', '2026-11-17', 55), ...LAST, old('Squat', '2026-11-17', 80, 'Lower')];
  assert.deepEqual(sessions(lifts).map(s => [s.date, s.block, s.entries.length]), [['2026-11-17', 'Upper A', 2], ['2026-11-17', 'Lower', 1], ['2026-11-10', 'Upper A', 2]]);
  assert.deepEqual(historyOf(lifts, 'Bench press').map(d => d.weight), [55, 55]);
  assert.deepEqual(hint(lastTime(lifts, 'Bench press', '2026-11-17'), 4), { kg: 55, reps: 7 });
  assert.deepEqual(hint(lastTime(lifts, 'Squat', '2026-11-20'), 0), { kg: 80, reps: null });
});

test('editing a lift from before sets were logged keeps it, even without reps', () => {
  const { entries } = save({ ...typed('Bench press', ['52.5', '']), topOnly: true });
  assert.deepEqual(entries, [{ exercise: 'Bench press', weight: 52.5, date: '2026-11-17', block: 'Upper A', isPR: false }]);
});
