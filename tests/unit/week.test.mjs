import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger, weekCounts, meets, remaining } from '../../app/js/core/week.js';
import { blocksFor, FULL_WEEK, MINIMUM_WEEK, MINIMUM, FULL, blockKind } from '../../app/js/core/plan.js';

const MONDAY = '2026-11-16', TUESDAY = '2026-11-17', WEDNESDAY = '2026-11-18', SATURDAY = '2026-11-21';
const count = data => weekCounts(buildLedger(data), MONDAY);

test('a session logged in detail and also ticked counts once', () => {
  const counts = count({
    mt: [{ date: WEDNESDAY, block: 'MT — Technique' }],
    lifts: [{ date: TUESDAY, exercise: 'Bench press', weight: 55, block: 'Upper A' }],
    blockDone: { [WEDNESDAY]: ['MT — Technique'], [TUESDAY]: ['Upper A'] },
  });
  assert.deepEqual(counts, { mt: 1, upper: 1, lower: 0, run: 0 });
});

test('several lifts in one sitting are one session', () => {
  const lifts = ['Bench press', 'Barbell row', 'Lateral raise'].map(exercise => ({ date: TUESDAY, exercise, weight: 20 }));
  assert.equal(count({ lifts }).upper, 1);
});

test('the Saturday double is two classes', () => {
  assert.equal(count({ blockDone: { [SATURDAY]: ['MT — Double'] } }).mt, 2);
});

test('lifts logged without a block are sorted into upper and lower', () => {
  const counts = count({ lifts: [{ date: TUESDAY, exercise: 'Romanian deadlift' }, { date: TUESDAY, exercise: 'Overhead press' }] });
  assert.deepEqual([counts.upper, counts.lower], [1, 1]);
});

test('both plans, followed exactly, reach their own weekly target', () => {
  for (const [week, target] of [[FULL_WEEK, FULL], [MINIMUM_WEEK, MINIMUM]]) {
    const blockDone = {};
    week.forEach((blocks, day) => { blockDone[`2026-11-${15 + (day || 7)}`] = blocks.map(b => b.name); });
    assert.ok(meets(count({ blockDone }), target), JSON.stringify(target));
  }
});

test('what is left is spelled out', () => {
  assert.deepEqual(remaining({ mt: 1, upper: 1, lower: 0, run: 0 }, MINIMUM), ['2 MT', '1 lower']);
});

test('a hectic week only changes that week, and your own notes replace the defaults', () => {
  const data = { busyWeek: MONDAY, planNotes: { 'Upper A': 'Garage, 6 am' } };
  assert.equal(blocksFor(data, SATURDAY)[0].name, 'MT — Sat class');
  assert.equal(blocksFor(data, '2026-11-28')[0].name, 'MT — Double');
  assert.equal(blocksFor(data, TUESDAY)[0].detail, 'Garage, 6 am');
});

test('every planned block is a kind the week can count', () => {
  for (const block of [...FULL_WEEK, ...MINIMUM_WEEK].flat()) assert.equal(blockKind(block.name), block.kind, block.name);
});
