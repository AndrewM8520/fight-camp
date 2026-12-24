import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyTargets, frequentMeals, perPortion, portionEntry, movePortions, portionsLeft, averageWeight } from '../../app/js/core/nutrition.js';
import { addDays } from '../../app/js/lib/dates.js';

const TODAY = '2026-11-19';
const lunch = { id: 'm1', name: 'Work lunch', kcal: 640, protein: 46, carbs: 70, fat: 17, left: 5, batch: 5 };

test('food targets follow the latest weigh-in, and the macros add up to the energy', () => {
  const profile = { height: 180, age: 20, sex: 'M' };
  const at = kg => dailyTargets({ profile, weights: [{ kg: 60 }, { kg }] });
  // 10 x 70 + 6.25 x 180 - 5 x 20 + 5 = 1730, x 1.725 + 200 = 3184, to the nearest 50
  const { kcal, protein, carbs, fat } = at(70);
  assert.deepEqual([kcal, protein], [3200, 180]);
  assert.ok(Math.abs(protein * 4 + carbs * 4 + fat * 9 - kcal) < 10);
  assert.ok(at(80).kcal > at(70).kcal);
});

test('meals logged more than once are offered, whatever the capitals, unless already saved', () => {
  const food = ['Oats', 'Rice', 'oats', 'Meal', 'Meal', 'Eggs', 'Rice', 'OATS', 'Work lunch', 'Work lunch'].map(name => ({ name, kcal: 400, protein: 20 }));
  assert.deepEqual(frequentMeals(food, [lunch]).map(m => m.name), ['Oats', 'Rice']);
});

test('a batch is split into equal portions', () => {
  assert.deepEqual(perPortion({ kcal: 3200, protein: 230, carbs: 350, fat: 85 }, 5), { kcal: 640, protein: 46, carbs: 70, fat: 17 });
  assert.equal(perPortion({ kcal: 500 }, 0).kcal, 500);
});

test('half and double portions scale the numbers and come out of the batch', () => {
  assert.deepEqual(portionEntry(lunch, 0.5, TODAY), { date: TODAY, name: 'Work lunch', kcal: 320, protein: 23, carbs: 35, fat: 9, mealId: 'm1', portion: 0.5, taken: 0.5 });
  const double = portionEntry(lunch, 2, TODAY);
  const [after] = movePortions([lunch], double, -1);
  assert.equal(after.left, 3);
  assert.equal(movePortions([after], double, 1)[0].left, 5);
});

test('the last half portion leaves none, and taking it back leaves a half again', () => {
  const nearly = { ...lunch, left: 0.5 }, entry = portionEntry(nearly, 1, TODAY);
  const after = movePortions([nearly], entry, -1);
  assert.equal(after[0].left, 0);
  assert.equal(movePortions(after, entry, 1)[0].left, 0.5);
});

test('a meal that is not counted has nothing to run out of', () => {
  const oats = { ...lunch, left: null }, entry = portionEntry(oats, 1, TODAY);
  assert.equal('taken' in entry, false);
  assert.deepEqual(movePortions([oats], entry, -1), [oats]);
  assert.deepEqual([null, 0, 0.5, 2.5, 5].map(left => portionsLeft({ left })), ['', 'none left', '½ left', '2½ left', '5 left']);
});

test('bodyweight is a 7-day average', () => {
  const weights = [{ date: addDays(TODAY, -20), kg: 60 }, { date: addDays(TODAY, -3), kg: 72 }, { date: TODAY, kg: 74 }];
  assert.equal(averageWeight({ weights }, TODAY), 73);
  assert.equal(averageWeight({ weights }, addDays(TODAY, -10)), 60);
  assert.equal(averageWeight({}, TODAY), null);
});
