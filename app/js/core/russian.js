// Russian: spaced-repetition cards, daily XP, streak and badges. No screen code here, so
// functions that hand out rewards return a list of events for the screen to show.
import { addDays, daysBetween } from '../lib/dates.js';
import { RU_VOCAB } from '../data/ru-vocab.js';

export const DAILY_XP_GOAL = 30;
export const NEW_PER_DAY = 10;
export const REVIEWS_PER_DAY = 20;
const MAX_FREEZES = 2;
const DAYS_PER_FREEZE = 5;
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
const KNOWN_BOX = 4;
const DAY_MS = 86400000;
const PARTNER_TOPICS = new Set(['sweet talk', 'pet names & texting', 'dates & plans', 'meeting family']);

export const MISSIONS = [
  { id: 'cards', title: 'Review 10 cards', target: 10, xp: 10 },
  { id: 'chat', title: 'Send 3 chat messages', target: 3, xp: 10 },
  { id: 'alphabet', title: 'Tap 5 alphabet letters', target: 5, xp: 5 },
];

export const BADGES = [
  { id: 'firstStep', name: 'First step', desc: 'Earn your first XP', test: s => s.totalXP >= 1 },
  { id: 'streak3', name: '3-day spark', desc: '3 days in a row', test: s => s.streak >= 3 },
  { id: 'streak7', name: 'Week warrior', desc: '7 days in a row', test: s => s.streak >= 7 },
  { id: 'streak30', name: 'Month strong', desc: '30 days in a row', test: s => s.streak >= 30 },
  { id: 'streak100', name: 'Century', desc: '100 days in a row', test: s => s.streak >= 100 },
  { id: 'xp100', name: '100 XP', desc: 'Earn 100 XP', test: s => s.totalXP >= 100 },
  { id: 'xp1000', name: '1,000 XP', desc: 'Earn 1,000 XP', test: s => s.totalXP >= 1000 },
  { id: 'known50', name: 'Word builder', desc: 'Know 50 cards', test: (s, data) => deckCounts(data).known >= 50 },
];

export function emptyStats() {
  return {
    streak: 0, longestStreak: 0, lastPracticeISO: null, freezes: 1, totalXP: 0,
    xp: {}, alphabetSeen: {}, chatTurns: {}, achievements: {}, missionState: {},
  };
}

export function stats(data) {
  data.ruStats = { ...emptyStats(), ...(data.ruStats || {}) };
  return data.ruStats;
}

// ----- streak -----

// Covers missed days with freezes, or resets the streak. Safe to call any number of times:
// once a freeze is spent, the covered days count as practised, so it isn't charged again.
export function rollOverStreak(data, today) {
  const s = stats(data);
  if (!s.lastPracticeISO || !s.streak) return false;
  const missed = daysBetween(s.lastPracticeISO, today) - 1;
  if (missed <= 0) return false;
  if (s.freezes >= missed) {
    s.freezes -= missed;
    s.lastPracticeISO = addDays(today, -1);
  } else {
    s.streak = 0;
  }
  return true;
}

export function streakIsLive(s, today) {
  return s.streak > 0 && !!s.lastPracticeISO && daysBetween(s.lastPracticeISO, today) <= 1;
}

// ----- XP, missions, badges -----

export function missionProgress(data, id, today) {
  const s = stats(data);
  if (id === 'cards') return s.missionState[today]?._cardsGraded || 0;
  if (id === 'chat') return s.chatTurns[today] || 0;
  return Object.keys(s.alphabetSeen[today] || {}).length;
}

export function recordXP(data, amount, reason, today) {
  const events = [];
  if (!(amount > 0)) return events;
  rollOverStreak(data, today);
  const s = stats(data);
  const firstToday = !(s.xp[today] > 0);
  s.xp[today] = (s.xp[today] || 0) + amount;
  s.totalXP += amount;
  events.push({ type: 'xp', text: `+${amount} XP for ${reason}` });

  if (firstToday) {
    if (s.lastPracticeISO !== today) s.streak = s.lastPracticeISO === addDays(today, -1) ? s.streak + 1 : 1;
    s.lastPracticeISO = today;
    s.longestStreak = Math.max(s.longestStreak, s.streak);
    if (s.streak % DAYS_PER_FREEZE === 0 && s.freezes < MAX_FREEZES) {
      s.freezes++;
      events.push({ type: 'freeze', text: 'Streak freeze earned. It covers one missed day.' });
    }
  }

  const done = (s.missionState[today] ||= {});
  for (const m of MISSIONS) {
    if (done[m.id] || missionProgress(data, m.id, today) < m.target) continue;
    done[m.id] = true;
    s.xp[today] += m.xp;
    s.totalXP += m.xp;
    events.push({ type: 'mission', text: `Mission done: ${m.title}. +${m.xp} XP` });
  }
  for (const b of BADGES) {
    if (s.achievements[b.id] || !b.test(s, data)) continue;
    s.achievements[b.id] = today;
    events.push({ type: 'badge', text: `Badge earned: ${b.name}` });
  }
  const habits = ((data.habits ||= {})[today] ||= {});
  if (s.xp[today] >= DAILY_XP_GOAL && !habits.russian) {
    habits.russian = true;
    events.push({ type: 'habit', text: 'Russian habit ticked for today' });
  }
  return events;
}

// First tap of each letter each day earns 1 XP, up to 10 letters
export function tapLetter(data, letter, today) {
  const seen = (stats(data).alphabetSeen[today] ||= {});
  if (seen[letter] || Object.keys(seen).length >= 10) return [];
  seen[letter] = true;
  return recordXP(data, 1, 'a letter', today);
}

// Chatting is the closest thing to the goal, so it pays well: 5 XP, up to 6 messages a day
export function chatTurn(data, today) {
  const s = stats(data);
  s.chatTurns[today] = (s.chatTurns[today] || 0) + 1;
  return s.chatTurns[today] <= 6 ? recordXP(data, 5, 'a chat message', today) : [];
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
  const unseen = RU_VOCAB.filter(v => isNewCard(data, v[0]));
  const partnerFirst = ['gf', 'partner'].includes(stats(data).focus) && unseen.find(v => PARTNER_TOPICS.has(v[4]));
  return partnerFirst || unseen[0] || null;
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
  if (grade === 'again') return [];
  const state = (stats(data).missionState[today] ||= {});
  state._cardsGraded = (state._cardsGraded || 0) + 1;
  return recordXP(data, { hard: 1, good: 2, easy: 3 }[grade], 'a card', today);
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
