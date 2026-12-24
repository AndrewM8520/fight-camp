import test from 'node:test';
import assert from 'node:assert/strict';
import * as ru from '../../app/js/core/russian.js';
import { RU_VOCAB } from '../../app/js/data/ru-vocab.js';
import { RU_ALPHABET } from '../../app/js/data/ru-alphabet.js';
import { summarise, POINTS } from '../../app/js/core/game.js';

const TODAY = '2026-11-19', NOW = Date.parse('2026-11-19T06:00:00Z');

test('enough practice in a day ticks the Russian habit, once', () => {
  const data = {};
  assert.equal(ru.recordXP(data, ru.DAILY_XP_GOAL - 1, TODAY), false);
  assert.equal(data.habits, undefined);
  assert.equal(ru.recordXP(data, 1, TODAY), true);
  assert.equal(data.habits[TODAY].russian, true);
  assert.equal(ru.recordXP(data, 5, TODAY), false);
});

test('practice opens the flower and earns points, up to a daily limit', () => {
  const data = {};
  ru.tapLetter(data, 'Ж', TODAY);
  const { points, todayState } = summarise(data, TODAY);
  assert.deepEqual([points, todayState], [1, 'open']);
  data.ruStats.xp[TODAY] = 29;
  assert.equal(summarise(data, TODAY).points, POINTS.russianPerDay);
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
  ru.tapLetter(data, 'Ж', TODAY);
  ru.tapLetter(data, 'Ж', TODAY);
  assert.equal(data.ruStats.xp[TODAY], 1);
});

test('only the Russian of a chat reply is read aloud', () => {
  assert.equal(ru.russianPart('Привет! 👋🏽 Как дела?\n[Privet! Kak dela?]\n(Hi! How are you?)\nCorrection: я рад, not я рада.'), 'Привет! Как дела?');
  assert.equal(ru.russianPart('Just English here.'), '');
});

test('every card is whole, and says which syllable to stress', () => {
  for (const [id, russian, spoken, english, topic, example] of RU_VOCAB) {
    assert.ok(id && /[а-яё]/i.test(russian) && spoken && english && topic, id);
    if (example !== undefined) assert.match(example, /^[^|]*[а-яё][^|]*\|[^|а-яё]*[a-z][^|]*$/i, id);
    // Words of two or more syllables have an accent, apart from ё, which is always stressed
    const words = russian.split(' ').filter(w => (w.match(/[аеиоуыэюя]/gi) || []).length > 1 && !/ё/i.test(w) && w !== 'из-за');
    assert.ok((spoken.match(/[áéíóúý]/gi) || []).length >= words.length, `${id} ${spoken}`);
    assert.doesNotMatch(spoken, /[а-яё]/i, id);
  }
  assert.equal(RU_ALPHABET.flatMap(g => g.items).length, 33);
});

test('it is one deck: no card twice, and no separate topics for a partner', () => {
  const unique = list => new Set(list).size;
  assert.equal(unique(RU_VOCAB.map(v => v[0])), RU_VOCAB.length);
  assert.equal(unique(RU_VOCAB.map(v => v[1].toLowerCase().replace(/[?!…]/g, ''))), RU_VOCAB.length);
  assert.equal(RU_VOCAB.some(v => /girlfriend|partner|sweet talk|family/i.test(v[4])), false);
});

test('progress on cards that stayed in the deck carries over', () => {
  // A few from each part of the first deck
  const data = { ruProgress: Object.fromEntries(['gr1', 'w001', 'qu1', 'gf02', 'gp07', 'gd07', 'gm05', 'sl12', 'n05'].map(id => [id, { box: 5, due: 0, lapses: 0 }])) };
  assert.equal(ru.deckCounts(data).known, 9);
});
