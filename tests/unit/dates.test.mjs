process.env.TZ = 'Australia/Sydney';
import test from 'node:test';
import assert from 'node:assert/strict';
import { localISO, addDays, daysBetween, weekStart, weekDates, relativeDay } from '../../app/js/lib/dates.js';

test('a morning in Sydney is filed under that day, not the UTC day before', () => {
  assert.equal(localISO(new Date('2026-11-18T21:30:00Z')), '2026-11-19'); // 8:30 am on the 19th
});

test('counting days survives both daylight-saving changes', () => {
  assert.equal(addDays('2026-10-03', 1), '2026-10-04');
  assert.equal(addDays('2026-10-04', 1), '2026-10-05');
  assert.equal(daysBetween('2026-10-01', '2026-10-10'), 9);
  assert.equal(daysBetween('2026-04-01', '2026-04-10'), 9);
});

test('weeks run Monday to Sunday', () => {
  assert.equal(weekStart('2026-11-19'), '2026-11-16');
  assert.equal(weekStart('2026-11-22'), '2026-11-16'); // a Sunday belongs to the week before it
  assert.equal(weekStart('2026-11-16'), '2026-11-16');
  assert.deepEqual(weekDates('2026-12-28').at(-1), '2027-01-03');
});

test('nearby days read as words', () => {
  const from = '2026-11-19';
  assert.deepEqual(['2026-11-19', '2026-11-20', '2026-11-18', '2026-11-26', '2026-11-12'].map(d => relativeDay(d, from)),
    ['today', 'tomorrow', 'yesterday', 'in 7 days', '7 days ago']);
});
