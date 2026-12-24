import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3, NO_BASE, deepEqual, sortLogs } from '../../app/js/core/merge.js';

const meal = (name, date = '2026-11-19') => ({ date, name, kcal: 500, protein: 30 });

test('logs added on both devices are all kept', () => {
  const base = { food: [meal('Oats')] };
  const merged = merge3(base, { food: [meal('Oats'), meal('Rice')] }, { food: [meal('Oats'), meal('Eggs')] });
  assert.deepEqual(merged.food.map(m => m.name).sort(), ['Eggs', 'Oats', 'Rice']);
});

test('a delete on one device sticks, even while the other adds', () => {
  const base = { food: [meal('Oats'), meal('Rice')] };
  const merged = merge3(base, { food: [meal('Rice')] }, { food: [meal('Oats'), meal('Rice'), meal('Eggs')] });
  assert.deepEqual(merged.food.map(m => m.name), ['Rice', 'Eggs']);
});

test('eating the same thing twice is two meals', () => {
  const base = { food: [meal('Shake')] };
  assert.equal(merge3(base, { food: [meal('Shake'), meal('Shake')] }, base).food.length, 2);
});

test('un-ticking carries across, and different habits on the same day combine', () => {
  const base = { habits: { d: { teethAM: true } } };
  const merged = merge3(base, { habits: { d: { teethAM: false } } }, { habits: { d: { teethAM: true, creatine: true } } });
  assert.deepEqual(merged.habits.d, { teethAM: false, creatine: true });
});

test('records with an id merge field by field', () => {
  const base = { assessments: [{ id: 'a', subject: 'Interclub', due: '2026-12-05' }] };
  const local = { assessments: [{ id: 'a', subject: 'Interclub', due: '2026-12-12' }] };
  const remote = { assessments: [{ id: 'a', subject: 'Interclub', due: '2026-12-05', time: '10 am' }, { id: 'b', subject: 'Grading' }] };
  assert.deepEqual(merge3(base, local, remote).assessments, [{ id: 'a', subject: 'Interclub', due: '2026-12-12', time: '10 am' }, { id: 'b', subject: 'Grading' }]);
});

test('a first sync keeps both sides without doubling what they share', () => {
  const merged = merge3(NO_BASE, { food: [meal('Oats'), meal('Rice')], a: 1 }, { food: [meal('Oats'), meal('Eggs')], a: 2 }, true);
  assert.equal(merged.food.length, 3);
  assert.equal(merged.a, 2); // the cloud copy is newer
});

test('key order never makes two entries look different', () => {
  assert.ok(deepEqual({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 }));
  assert.equal(merge3(NO_BASE, { food: [{ a: 1, b: 2 }] }, { food: [{ b: 2, a: 1 }], x: 1 }).food.length, 1);
});

test('two devices logging and deleting at random always end up the same, with nothing lost', () => {
  let seed = 7;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 200; round++) {
    let cloud = { food: [], habits: {} };
    const devices = [0, 1].map(() => ({ data: structuredClone(cloud), base: structuredClone(cloud) }));
    const alive = new Set();
    const sync = d => { cloud = sortLogs(merge3(d.base, d.data, cloud)); d.data = structuredClone(cloud); d.base = structuredClone(cloud); };
    for (let step = 0; step < 12; step++) {
      const d = devices[random(2)];
      if (random(4) === 0 && d.data.food.length) {
        alive.delete(d.data.food.splice(random(d.data.food.length), 1)[0].name);
      } else if (random(3) === 0) sync(d);
      else { const name = `${round}-${step}`; alive.add(name); d.data.food.unshift(meal(name)); d.data.habits[name] = { on: true }; }
    }
    sync(devices[0]); sync(devices[1]); sync(devices[0]);
    assert.ok(deepEqual(devices[0].data, devices[1].data));
    assert.deepEqual(new Set(cloud.food.map(m => m.name)), alive);
  }
});
