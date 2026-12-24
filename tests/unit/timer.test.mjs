import test from 'node:test';
import assert from 'node:assert/strict';
import { timerAt, cues, phases, roundsDone, clock, DEFAULT_TIMER } from '../../app/js/core/timer.js';

const two = { rounds: 2, work: 60, rest: 30 }; // ready 0-10, round 10-70, rest 70-100, round 100-160
const at = seconds => { const { phase, round, left } = timerAt(two, seconds * 1000); return [phase, round, left / 1000]; };

test('ready, round, rest, round, done', () => {
  assert.deepEqual(at(0), ['ready', 1, 10]);
  assert.deepEqual(at(10), ['work', 1, 60]);
  assert.deepEqual(at(69), ['work', 1, 1]);
  assert.deepEqual(at(70), ['rest', 1, 30]);
  assert.deepEqual(at(100), ['work', 2, 60]);
  assert.deepEqual(at(160), ['done', 2, 0]);
  assert.deepEqual(at(9999), ['done', 2, 0]);
});

test('a fight is five threes with two minutes between, and no rest after the last', () => {
  assert.equal(phases(DEFAULT_TIMER).at(-1).to / 1000, 10 + 5 * 180 + 4 * 120);
});

test('no rest means the rounds run straight on', () => {
  assert.deepEqual(phases({ rounds: 2, work: 60, rest: 0 }).map(p => p.phase), ['ready', 'work', 'work']);
});

test('the bell, the ten second warning and the counts come when they should', () => {
  assert.deepEqual(cues(two).map(c => `${c.at / 1000} ${c.sound}`), [
    '7 count', '8 count', '9 count', '10 start', '60 warning', '70 end',
    '97 count', '98 count', '99 count', '100 start', '150 warning', '160 finish',
  ]);
  assert.ok(timerAt(two, 65000).warning);
  assert.ok(!timerAt(two, 30000).warning);
});

test('stopping early logs only the rounds you finished', () => {
  assert.deepEqual([69, 70, 159, 160].map(s => roundsDone(two, s * 1000)), [0, 1, 1, 2]);
});

test('the clock counts down to zero without showing 0:00 early', () => {
  assert.deepEqual([180000, 179001, 60000, 1, 0].map(clock), ['3:00', '3:00', '1:00', '0:01', '0:00']);
});
