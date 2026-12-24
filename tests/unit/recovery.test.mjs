import test from 'node:test';
import assert from 'node:assert/strict';
import { recovery } from '../../app/js/core/recovery.js';
import { summarise, POINTS } from '../../app/js/core/game.js';
import { addDays } from '../../app/js/lib/dates.js';

const TODAY = '2026-11-19';
const mornings = list => ({ checkins: Object.fromEntries(list.map((m, i) => [addDays(TODAY, -i), m])) });

test('sleep and how you felt are only compared once there is enough of both', () => {
  const short = { sleep: 6, feel: 2, sore: ['Shins'] }, long = { sleep: 8, feel: 4, sore: [] };
  assert.equal(recovery(mornings([short, short, long, long]), TODAY).bySleep, null);
  const { bySleep, averageSleep, sore } = recovery(mornings([...Array(5).fill(short), ...Array(5).fill(long)]), TODAY);
  assert.deepEqual(bySleep, { short: 2, long: 4 });
  assert.equal(averageSleep, 7);
  assert.deepEqual(sore, [{ area: 'Shins', count: 5 }]);
});

test('nothing logged is nothing to say', () => {
  assert.deepEqual(recovery({}, TODAY), { mornings: [], averageSleep: null, bySleep: null, sore: [] });
});

test('a check-in earns points but leaves the flower for something you do', () => {
  const { points, todayState } = summarise(mornings([{ sleep: 8, feel: 4, sore: [] }]), TODAY);
  assert.deepEqual([points, todayState], [POINTS.checkin, 'none']);
});
