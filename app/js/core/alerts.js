// Phone alerts. The app works out the next week of notifications from your logs and hands
// the list to the server (netlify/), which only sends each one when its time comes. The
// list is sent again after every change, so anything you've already logged drops out.
import { addDays, weekday, weekStart, weekDates } from '../lib/dates.js';
import { blocksFor, blockLabel } from './plan.js';
import { buildLedger, weekCounts } from './week.js';
import { flowerState, weekPoints } from './game.js';

const DAYS_AHEAD = 7; // after a week away the alerts stop by themselves
export const ALERTS = [
  { kind: 'morning', label: 'Morning check-in', time: '08:00', about: 'Opens straight to it.' },
  { kind: 'training', label: 'Training today', time: '12:00', about: "What's planned. Nothing on rest days." },
  { kind: 'evening', label: 'Evening nudge', time: '20:30', about: "Only if today's flower isn't open." },
  { kind: 'sunday', label: 'Sunday recap', time: '19:00', about: 'Sessions, flowers, best lift and points.' },
];

const NUDGES = [
  ["Today's flower is still a bud", 'One tick opens it.'],
  ['Room on the garland', 'Log one thing and today is on it.'],
  ['Two taps before bed', 'Teeth and creatine count.'],
  ['How was today?', 'A meal, a session or a rest day all open the flower.'],
];

// { morning: { on, time }, ... }, with anything you haven't changed at its default
export function alertSettings(data) {
  return Object.fromEntries(ALERTS.map(({ kind, time }) => [kind, { on: true, time, ...data.alerts?.[kind] }]));
}

const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function weekRecap(data, monday) {
  const ledger = buildLedger(data), days = weekDates(monday);
  const sessions = Object.values(weekCounts(ledger, monday)).reduce((a, b) => a + b, 0);
  const flowers = days.filter(iso => flowerState(ledger.get(iso)) !== 'none').length;
  const lifts = (data.lifts || []).filter(l => days.includes(l.date) && l.weight);
  const best = lifts.find(l => l.isPR) || lifts.toSorted((a, b) => b.weight - a.weight)[0];
  if (!flowers) return 'A quiet week. A new garland starts tomorrow.';
  return `${count(sessions, 'session')}, ${count(flowers, 'flower')} and ${weekPoints(ledger, monday).toLocaleString('en-AU')} points.`
    + (best ? ` ${best.isPR ? 'New best' : 'Top lift'}: ${best.exercise} ${best.weight} kg.` : '');
}

// [{ id, at, title, body, open }]. The id is the kind and day, so one is never sent twice.
export function buildOutbox(data, now = new Date(), today) {
  const settings = alertSettings(data), ledger = buildLedger(data), items = [];
  const add = (kind, iso, title, body, open) => {
    const at = new Date(`${iso}T${settings[kind].time}:00`).getTime(); // local time, wherever you are
    if (settings[kind].on && at > now.getTime()) items.push({ id: `${kind}:${iso}`, at, title, body, open });
  };
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const iso = addDays(today, i);
    if (!data.checkins?.[iso]) add('morning', iso, 'Good morning', 'How did you sleep? The check-in takes ten seconds.', 'checkin');
    const toDo = blocksFor(data, iso).filter(b => b.kind !== 'rest' && !data.blockDone?.[iso]?.includes(b.name));
    if (toDo.length && !data.habits?.[iso]?._rest) add('training', iso, `Today: ${toDo.map(b => blockLabel(b.name)).join(' and ')}`, toDo.map(b => b.detail).join(' '), 'today');
    if (flowerState(ledger.get(iso)) === 'none') add('evening', iso, ...NUDGES[Number(iso.slice(8)) % NUDGES.length], 'today');
    if (weekday(iso) === 0 && weekStart(iso) === weekStart(today)) add('sunday', iso, 'Your week', weekRecap(data, weekStart(iso)), 'recap');
  }
  return items.sort((a, b) => a.at - b.at);
}
