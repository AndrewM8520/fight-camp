// Russian: spaced-repetition cards, the alphabet and chat. What you practise in a day is
// saved as that day's XP, which the garland turns into points (core/game.js). Saved data
// from the old streak, missions and badges is left alone.
import { RU_VOCAB } from '../data/ru-vocab.js';

export const DAILY_XP_GOAL = 30; // ticks the Russian habit
export const NEW_PER_DAY = 10;
export const REVIEWS_PER_DAY = 20;
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
const KNOWN_BOX = 4;
const DAY_MS = 86400000;

export function stats(data) {
  data.ruStats = { xp: {}, alphabetSeen: {}, chatTurns: {}, ...data.ruStats };
  return data.ruStats;
}

// True if this was what ticked the habit
export function recordXP(data, amount, today) {
  const s = stats(data);
  s.xp[today] = (s.xp[today] || 0) + amount;
  if (s.xp[today] < DAILY_XP_GOAL || data.habits?.[today]?.russian) return false;
  ((data.habits ||= {})[today] ||= {}).russian = true;
  return true;
}

// First tap of each letter each day earns 1 XP, up to 10 letters
export function tapLetter(data, letter, today) {
  const seen = (stats(data).alphabetSeen[today] ||= {});
  if (seen[letter] || Object.keys(seen).length >= 10) return false;
  seen[letter] = true;
  return recordXP(data, 1, today);
}

// Chatting is the closest thing to the goal, so it pays well: 5 XP, up to 6 messages a day
export function chatTurn(data, today) {
  const s = stats(data);
  s.chatTurns[today] = (s.chatTurns[today] || 0) + 1;
  return s.chatTurns[today] <= 6 && recordXP(data, 5, today);
}

// ----- cards -----

const progress = data => (data.ruProgress ||= {});
const card = (data, id) => progress(data)[id] || { box: 0, due: 0, lapses: 0 };
export const isNewCard = (data, id) => !progress(data)[id];

export function deckCounts(data) {
  const counts = { new: 0, learning: 0, known: 0, total: RU_VOCAB.length };
  for (const [id] of RU_VOCAB) {
    const { box } = card(data, id);
    counts[box === 0 ? 'new' : box >= KNOWN_BOX ? 'known' : 'learning']++;
  }
  return counts;
}

export function topicCounts(data) {
  const topics = new Map();
  for (const [id, , , , topic] of RU_VOCAB) {
    if (!topics.has(topic)) topics.set(topic, { topic, known: 0, total: 0 });
    const t = topics.get(topic);
    t.total++;
    if (card(data, id).box >= KNOWN_BOX) t.known++;
  }
  return [...topics.values()];
}

// Today's card log. Daily caps mean a break never turns into a wall of overdue cards.
export function dayLog(data, today) {
  const logs = (stats(data).dayLog ||= {});
  logs[today] ||= { newIds: [], revIds: [], extra: 0 };
  for (const old of Object.keys(logs).sort().slice(0, -14)) delete logs[old];
  return logs[today];
}

export function sessionLeft(data, today, now = Date.now()) {
  const log = dayLog(data, today);
  const newAllowance = Math.max(0, NEW_PER_DAY + log.extra - log.newIds.length);
  const reviewAllowance = Math.max(0, REVIEWS_PER_DAY + log.extra - log.revIds.length);
  const unseen = RU_VOCAB.filter(v => isNewCard(data, v[0])).length;
  const due = RU_VOCAB.filter(v => !isNewCard(data, v[0]) && card(data, v[0]).due <= now).length;
  return { newAllowance, reviewAllowance, newToday: Math.min(newAllowance, unseen), reviewsToday: Math.min(reviewAllowance, due), anyLeft: unseen + due > 0 };
}

export function nextCard(data, today, now = Date.now(), random = Math.random) {
  const log = dayLog(data, today);
  const { newAllowance, reviewAllowance } = sessionLeft(data, today, now);
  const started = new Set([...log.newIds, ...log.revIds]);
  // Cards already started today (marked Again) always come back; other reviews are capped
  const reviews = RU_VOCAB
    .filter(v => !isNewCard(data, v[0]) && card(data, v[0]).due <= now && (started.has(v[0]) || reviewAllowance > 0))
    .sort((a, b) => card(data, a[0]).box - card(data, b[0]).box);
  if (reviews.length) return reviews[Math.floor(random() * Math.min(6, reviews.length))];
  if (!newAllowance) return null;
  return RU_VOCAB.find(v => isNewCard(data, v[0])) || null; // the deck is in the order worth learning it
}

export function gradeCard(data, id, grade, today, now = Date.now()) {
  const log = dayLog(data, today);
  if (!log.newIds.includes(id) && !log.revIds.includes(id)) (isNewCard(data, id) ? log.newIds : log.revIds).push(id);
  const c = { ...card(data, id) };
  const last = BOX_DAYS.length - 1;
  if (grade === 'again') { c.box = 1; c.lapses = (c.lapses || 0) + 1; }
  if (grade === 'hard') c.box = Math.max(1, c.box);
  if (grade === 'good') c.box = Math.min(last, c.box + 1);
  if (grade === 'easy') c.box = Math.min(last, c.box + 2);
  c.due = grade === 'again' ? now + 30000 : now + BOX_DAYS[c.box] * DAY_MS;
  progress(data)[id] = c;
  return grade !== 'again' && recordXP(data, { hard: 1, good: 2, easy: 3 }[grade], today);
}

// Just the Russian lines of a chat reply, for reading aloud: skips the [transliteration],
// the (translation), emoji and the correction note
export function russianPart(reply) {
  const isAside = line => /^[[(]/.test(line) || /^correction/i.test(line);
  const lines = reply.split('\n').map(l => l.trim()).filter(Boolean);
  const firstAside = lines.findIndex(isAside);
  const hasCyrillic = line => /[а-яё]/i.test(line);
  let russian = (firstAside < 0 ? lines : lines.slice(0, firstAside)).filter(hasCyrillic);
  if (!russian.length) russian = lines.filter(l => hasCyrillic(l) && !isAside(l));
  return russian.join(' ').replace(/\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}]|\u200D|\uFE0F/gu, '').replace(/\s+/g, ' ').trim();
}
