// Road to the fight: a ladder of milestones with projections from your own logs.
import { addDays, daysBetween, formatShort, toDate } from '../lib/dates.js';

export const DEFAULT_FIGHT_DATE = '2027-12-01';

// Ids are saved once a milestone is done, so don't rename them. The numbers in the bench
// and bodyweight ids are from the first version; the real targets follow your goals.
export function milestones(profile) {
  const bench = profile.benchGoal, weight = profile.goalWeight;
  return [
    { id: 'spar1', icon: 'glove', name: 'First sparring session', kind: 'spar', target: 1 },
    { id: 'bench55', icon: 'bar', name: `Bench ${bench - 5} kg`, kind: 'bench', target: bench - 5 },
    { id: 'spar10', icon: 'glove', name: '10 sparring sessions', kind: 'spar', target: 10 },
    { id: 'run23', icon: 'run', name: '5K under 23:00', kind: '5k', target: 23 },
    { id: 'bench60', icon: 'bar', name: `Bench ${bench} kg`, kind: 'bench', target: bench },
    { id: 'bw75', icon: 'scale', name: `Bodyweight ${weight - 3} kg`, kind: 'weight', target: weight - 3 },
    { id: 'rounds3', icon: 'glove', name: '3 hard rounds without gassing', kind: 'manual' },
    { id: 'spar25', icon: 'glove', name: '25 sparring sessions', kind: 'spar', target: 25 },
    { id: 'interclub', icon: 'glove', name: 'First interclub', kind: 'manual', dated: true },
    { id: 'bw78', icon: 'scale', name: `Bodyweight ${weight} kg`, kind: 'weight', target: weight },
    { id: 'spar50', icon: 'glove', name: '50 sparring sessions', kind: 'spar', target: 50 },
    { id: 'camp', icon: 'plane', name: 'Book the Thailand camp', kind: 'manual', dated: true },
    { id: 'fight', icon: 'garland', name: 'Fight', kind: 'fight' },
  ];
}

export function roadState(data) {
  if (!data.roadmap || typeof data.roadmap !== 'object') data.roadmap = {};
  const road = data.roadmap;
  road.fightDate ||= DEFAULT_FIGHT_DATE;
  road.done ||= {};
  road.dates ||= {};
  return road;
}

export function sparringDays(data, upTo) {
  const days = new Set();
  for (const s of data.mt || []) {
    if (!s.date || s.date > upTo) continue;
    if ([...(s.components || []), s.type, s.block].some(x => /spar/i.test(x || ''))) days.add(s.date);
  }
  for (const [iso, names] of Object.entries(data.blockDone || {})) {
    if (iso <= upTo && (names || []).some(n => /spar/i.test(n))) days.add(iso);
  }
  return days.size;
}

export function bestLift(data, exercise, upTo = '9999') {
  const lifts = (data.lifts || []).filter(l => l.exercise === exercise && l.date && l.date <= upTo);
  return lifts.length ? Math.max(...lifts.map(l => l.weight)) : null;
}

// 7-day average, so one salty dinner doesn't move the projection
export function averageWeight(data, iso) {
  const upTo = (data.weights || []).filter(w => w.date && w.date <= iso);
  if (!upTo.length) return null;
  const recent = upTo.filter(w => w.date >= addDays(iso, -6));
  if (!recent.length) return upTo[upTo.length - 1].kg;
  return recent.reduce((sum, w) => sum + w.kg, 0) / recent.length;
}

export function best5k(data) {
  const runs = (data.cardio || []).filter(c => c.duration > 0 && (
    (c.distance >= 4.95 && /run/i.test(c.type || '')) || (!c.distance && /^5K/i.test(c.type || ''))));
  if (!runs.length) return null;
  // A longer run counts as a 5K at the same pace
  return Math.min(...runs.map(c => (c.distance > 5 ? c.duration * 5 / c.distance : c.duration)));
}

export function formatMinutes(minutes) {
  const total = Math.round(minutes * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function projection(remaining, perWeek, unit, today) {
  if (!(perWeek > 0) || remaining <= 0) return null;
  const weeks = remaining / perWeek;
  const rate = `${Math.round(perWeek * 10) / 10 || perWeek.toFixed(2)} ${unit} a week`;
  if (weeks <= 1.5) return `About a week away at ${rate}`;
  if (weeks > 60) return `Over a year away at ${rate}`;
  return `Around ${formatShort(addDays(today, Math.round(weeks * 7)))} at ${rate}`;
}

const clamp = x => Math.min(1, Math.max(0, x || 0));

// { met, label, progress (0 to 1), note }
export function measure(m, data, today) {
  const road = roadState(data);
  const monthAgo = addDays(today, -28);

  if (m.kind === 'spar') {
    const count = sparringDays(data, today);
    const perWeek = (count - sparringDays(data, monthAgo)) / 4;
    return {
      met: count >= m.target, label: `${count} of ${m.target}`, progress: clamp(count / m.target),
      note: projection(m.target - count, perWeek, 'sessions', today)
        || (count ? 'None in the last 4 weeks' : 'Counts Muay Thai logs with light or hard sparring ticked'),
    };
  }
  if (m.kind === 'bench') {
    const best = bestLift(data, 'Bench press', today);
    if (best === null) return { met: false, label: `${m.target} kg`, progress: 0, note: 'Log a bench session to start' };
    const first = data.lifts.filter(l => l.exercise === 'Bench press').map(l => l.date).sort()[0];
    const span = Math.min(56, Math.max(7, daysBetween(first, today)));
    const perWeek = (best - (bestLift(data, 'Bench press', addDays(today, -span)) ?? best)) / (span / 7);
    return {
      met: best >= m.target, label: `${best} of ${m.target} kg`, progress: clamp(best / m.target),
      note: projection(m.target - best, perWeek, 'kg', today) || 'No bench PR in the last 8 weeks',
    };
  }
  if (m.kind === 'weight') {
    const now = averageWeight(data, today);
    if (now === null) return { met: false, label: `${m.target} kg`, progress: 0, note: 'Log a weigh-in to start' };
    const then = averageWeight(data, monthAgo);
    const perWeek = then === null ? 0 : (now - then) / 4;
    return {
      met: now >= m.target, label: `Now ${now.toFixed(1)} kg`, progress: clamp((now - m.target + 8) / 8),
      note: projection(m.target - now, perWeek, 'kg', today) || 'Flat or dropping over 4 weeks, so eat a bit more',
    };
  }
  if (m.kind === '5k') {
    const best = best5k(data);
    if (best === null) return { met: false, label: formatMinutes(m.target), progress: 0, note: 'Log a 5K with its time to start' };
    return {
      met: best <= m.target, label: `Best ${formatMinutes(best)}`, progress: clamp((m.target + 4 - best) / 4),
      note: best > m.target ? `${formatMinutes(best - m.target)} to cut` : '',
    };
  }
  if (m.kind === 'fight') {
    const days = daysBetween(today, road.fightDate);
    return { met: !!road.done[m.id], label: days >= 0 ? `${days} days` : formatShort(road.fightDate), progress: 0, note: '' };
  }
  const date = road.dates[m.id];
  const days = date ? daysBetween(today, date) : null;
  return {
    met: !!road.done[m.id], label: days === null ? '' : days >= 0 ? `In ${days} days` : formatShort(date),
    progress: road.done[m.id] ? 1 : 0,
    note: !m.dated ? 'Tick it off when it happens' : date ? `Planned for ${formatShort(date)}` : 'No date set yet',
  };
}

const isMeasured = m => m.kind !== 'manual' && m.kind !== 'fight';

// Ticks measured milestones the first time they're met. The very first run is silent, so
// ones you'd already passed don't all celebrate at once. One ticked today is un-ticked if
// the log behind it was undone or deleted.
export function tickMilestones(data, today) {
  const road = roadState(data);
  const firstRun = !road.seeded;
  const measured = milestones(data.profile).filter(isMeasured).map(m => ({ m, met: measure(m, data, today).met }));
  const ticked = measured.filter(({ m, met }) => met && !road.done[m.id]).map(({ m }) => m);
  const mistaken = measured.filter(({ m, met }) => !met && road.done[m.id] === today).map(({ m }) => m);
  for (const m of ticked) road.done[m.id] = today;
  for (const m of mistaken) delete road.done[m.id];
  if (firstRun) road.seeded = today;
  return { changed: firstRun || ticked.length + mistaken.length > 0, celebrate: firstRun ? [] : ticked };
}

// After a goal changes, un-tick bench and weight milestones that aren't met any more
export function recheckGoals(data, today) {
  const road = roadState(data);
  for (const m of milestones(data.profile)) {
    if ((m.kind === 'bench' || m.kind === 'weight') && road.done[m.id] && !measure(m, data, today).met) delete road.done[m.id];
  }
}

export function fightMonth(data) {
  return toDate(roadState(data).fightDate).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
}
