process.env.TZ = 'Australia/Sydney';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOutbox, alertSettings, weekRecap } from '../../app/js/core/alerts.js';

const THURSDAY = '2026-11-19', EARLY = new Date('2026-11-19T06:00:00+11:00');
const outbox = (data, now = EARLY, today = THURSDAY) => buildOutbox(data, now, today);
const on = (items, iso) => items.filter(i => i.id.endsWith(iso)).map(i => i.id.split(':')[0]);

test('a training day gets the morning, training and evening alerts, at your own time of day', () => {
  const items = outbox({});
  assert.deepEqual(on(items, THURSDAY), ['morning', 'training', 'evening']);
  assert.equal(new Date(items[0].at).toISOString(), '2026-11-18T21:00:00.000Z'); // 8 am in Sydney
  assert.equal(items[1].title, 'Today: MT Sparring/Clinch');
});

test('whatever you have already logged is not mentioned again', () => {
  const day = data => on(outbox(data), THURSDAY);
  assert.deepEqual(day({ checkins: { [THURSDAY]: { feel: 4 } } }), ['training', 'evening']);
  assert.deepEqual(day({ blockDone: { [THURSDAY]: ['MT — Sparring/Clinch'] } }), ['morning']);
  assert.deepEqual(day({ habits: { [THURSDAY]: { creatine: true } } }), ['morning', 'training']);
});

test('rest days have no training alert, and Sunday has the recap', () => {
  const items = outbox({});
  assert.deepEqual(on(items, '2026-11-22'), ['morning', 'sunday', 'evening']);
  assert.deepEqual(on(items, '2026-11-23'), ['morning', 'evening']);
});

test('a time that has passed is skipped, and anything switched off stays off', () => {
  assert.deepEqual(on(outbox({}, new Date('2026-11-19T13:00:00+11:00')), THURSDAY), ['evening']);
  assert.deepEqual(on(outbox({ alerts: { evening: { on: false } } }), THURSDAY), ['morning', 'training']);
  assert.deepEqual(alertSettings({ alerts: { evening: { time: '21:00' } } }).evening, { on: true, time: '21:00' });
});

test('after a week away there is nothing left to send', () => {
  const items = outbox({});
  assert.ok(items.length <= 40 && Math.max(...items.map(i => i.at)) < EARLY.getTime() + 7 * 86400000);
});

test('the recap adds up the week', () => {
  const data = {
    blockDone: { '2026-11-17': ['Upper A'], '2026-11-18': ['MT — Technique'] },
    lifts: [{ exercise: 'Bench press', weight: 57.5, date: '2026-11-17', block: 'Upper A', isPR: true }],
  };
  assert.equal(weekRecap(data, '2026-11-16'), '2 sessions, 2 flowers and 85 points. New best: Bench press 57.5 kg.');
  assert.equal(weekRecap({}, '2026-11-16'), 'A quiet week. A new garland starts tomorrow.');
});
