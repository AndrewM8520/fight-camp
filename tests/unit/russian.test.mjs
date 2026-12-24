import test from 'node:test';
import assert from 'node:assert/strict';
import * as ru from '../../app/js/core/russian.js';
import { RU_VOCAB } from '../../app/js/data/ru-vocab.js';
import { RU_ALPHABET } from '../../app/js/data/ru-alphabet.js';
import { addDays } from '../../app/js/lib/dates.js';

const TODAY = '2026-11-19', NOW = Date.parse('2026-11-19T06:00:00Z');
const withStreak = (streak, daysAgo, freezes) => ({ ruStats: { streak, freezes, longestStreak: streak, lastPracticeISO: addDays(TODAY, -daysAgo) } });

// The first version charged the freeze and then, the next time it looked, reset the streak
test('a freeze covers a missed day once, however often the app is opened', () => {
  const data = withStreak(12, 2, 1);
  for (let i = 0; i < 5; i++) ru.rollOverStreak(data, TODAY);
  assert.deepEqual([data.ruStats.streak, data.ruStats.freezes], [12, 0]);
  ru.recordXP(data, 5, 'a card', TODAY);
  assert.equal(data.ruStats.streak, 13);
});

test('without enough freezes the streak restarts, and the longest one is kept', () => {
  const data = withStreak(12, 4, 2);
  ru.rollOverStreak(data, TODAY);
  assert.deepEqual([data.ruStats.streak, data.ruStats.freezes, data.ruStats.longestStreak], [0, 2, 12]);
  ru.recordXP(data, 5, 'a card', TODAY);
  assert.equal(data.ruStats.streak, 1);
});

test('practising twice in a day adds one to the streak, and every fifth day earns a freeze', () => {
  const data = withStreak(4, 1, 0);
  ru.recordXP(data, 5, 'a card', TODAY);
  const events = ru.recordXP(data, 5, 'a card', TODAY);
  assert.deepEqual([data.ruStats.streak, data.ruStats.freezes], [5, 1]);
  assert.ok(!events.some(e => e.type === 'freeze'));
});

test('reaching the daily goal ticks the Russian habit', () => {
  const data = {};
  const events = ru.recordXP(data, ru.DAILY_XP_GOAL, 'a card', TODAY);
  assert.equal(data.habits[TODAY].russian, true);
  assert.ok(events.some(e => e.type === 'habit') && events.some(e => e.type === 'badge'));
});

test('a day is capped at ten new cards, and ten more can be asked for', () => {
  const data = {};
  const study = () => { let n = 0; for (let c; (c = ru.nextCard(data, TODAY, NOW, () => 0)); n++) ru.gradeCard(data, c[0], 'good', TODAY, NOW); return n; };
  assert.equal(study(), ru.NEW_PER_DAY);
  ru.dayLog(data, TODAY).extra += 10;
  assert.equal(study(), 10);
});

test('good and easy push a card further out; again brings it back within the minute', () => {
  const data = {}, [id] = RU_VOCAB[0], day = 86400000;
  const due = grade => { ru.gradeCard(data, id, grade, TODAY, NOW); return (data.ruProgress[id].due - NOW) / day; };
  assert.deepEqual([due('good'), due('good'), due('easy')], [1, 2, 8]);
  assert.ok(due('again') < 1 / 1440);
});

test('letters pay once a day each', () => {
  const data = {};
  assert.ok(ru.tapLetter(data, 'Ж', TODAY).length);
  assert.deepEqual(ru.tapLetter(data, 'Ж', TODAY), []);
});

test('only the Russian of a chat reply is read aloud', () => {
  assert.equal(ru.russianPart('Привет! 👋🏽 Как дела?\n[Privet! Kak dela?]\n(Hi! How are you?)\nCorrection: я рад, not я рада.'), 'Привет! Как дела?');
  assert.equal(ru.russianPart('Just English here.'), '');
});

test('the deck and alphabet are complete', () => {
  assert.equal(RU_VOCAB.length, 375);
  assert.equal(new Set(RU_VOCAB.map(v => v[0])).size, 375);
  assert.ok(RU_VOCAB.every(([, russian, translit, english, topic]) => /[а-яё]/i.test(russian) && translit && english && topic));
  assert.equal(RU_ALPHABET.flatMap(g => g.items).length, 33);
});
