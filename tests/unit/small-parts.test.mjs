import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyTargets, frequentMeals } from '../../app/js/core/nutrition.js';
import { reminderFile } from '../../app/js/core/ics.js';
import { html } from '../../app/js/lib/dom.js';

test('food targets follow the latest weigh-in', () => {
  const profile = { height: 180, age: 20, sex: 'M' };
  const at = kg => dailyTargets({ profile, weights: [{ kg: 60 }, { kg }] });
  // 10 x 70 + 6.25 x 180 - 5 x 20 + 5 = 1730, x 1.725 + 200 = 3184, to the nearest 50
  assert.deepEqual(at(70), { kcal: 3200, protein: 180 });
  assert.ok(at(80).kcal > at(70).kcal);
});

test('usual meals are the ones logged most, whatever the capitals', () => {
  const food = ['Oats', 'Rice', 'oats', 'Meal', 'Eggs', 'Rice', 'OATS'].map(name => ({ name, kcal: 400, protein: 20 }));
  assert.deepEqual(frequentMeals(food, 2).map(m => m.name), ['Oats', 'Rice']);
});

test('the reminder is a valid daily calendar event that replaces the old one', () => {
  const file = reminderFile({ time: '20:30', startISO: '2026-11-19', url: 'https://example.com/a-fairly-long-address/', now: new Date('2026-11-19T00:00:00Z') });
  assert.match(file, /DTSTART:20261119T203000\r\n/);
  assert.match(file, /RRULE:FREQ=DAILY\r\n/);
  assert.match(file, /UID:daily-checkin@fightcamp\.andrew\r\n/);
  assert.ok(file.split('\r\n').every(line => line.length <= 75));
  assert.match(file.replaceAll('\r\n ', ''), /done\.\\n\\nOpen: https:\/\/example\.com\/a-fairly-long-address\//);
});

test('anything typed into the app is text, never markup', () => {
  const name = '<img src=x onerror="alert(1)">';
  assert.equal(String(html`<b title="${name}">${name}</b>`), '<b title="&lt;img src=x onerror=&quot;alert(1)&quot;&gt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</b>');
  assert.equal(String(html`${[1, 2].map(n => html`<i>${n}</i>`)}${null}${false}${0}`), '<i>1</i><i>2</i>0');
});
