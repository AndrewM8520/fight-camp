// The round timer, worked out from how long it's been running. The screen can be late or
// skip a beat without the clock drifting.
export const READY_MS = 10000;
export const WARNING_MS = 10000;
export const DEFAULT_TIMER = { rounds: 5, work: 180, rest: 120 }; // a full Muay Thai fight

// The stretches of a session: [{ phase, round, from, to }] in milliseconds
export function phases({ rounds, work, rest }) {
  const list = [{ phase: 'ready', round: 1, from: 0, to: READY_MS }];
  for (let round = 1; round <= rounds; round++) {
    const add = (phase, seconds) => { const from = list.at(-1).to; if (seconds > 0) list.push({ phase, round, from, to: from + seconds * 1000 }); };
    add('work', work);
    if (round < rounds) add('rest', rest);
  }
  return list;
}

export function timerAt(settings, elapsed) {
  const list = phases(settings), now = list.find(p => elapsed < p.to);
  if (!now) return { phase: 'done', round: settings.rounds, left: 0, finished: true };
  return { phase: now.phase, round: now.round, left: now.to - elapsed, warning: now.phase === 'work' && now.to - elapsed <= WARNING_MS && now.to - now.from > WARNING_MS * 2 };
}

// The sounds, in order: three counts before each round, the bell, a warning, the bell again
export function cues(settings) {
  const list = phases(settings), out = [];
  for (const p of list) {
    if (p.phase === 'work') {
      out.push({ at: p.from, sound: 'start' });
      if (p.to - p.from > WARNING_MS * 2) out.push({ at: p.to - WARNING_MS, sound: 'warning' });
      out.push({ at: p.to, sound: p === list.at(-1) ? 'finish' : 'end' });
    } else {
      for (const seconds of [3, 2, 1]) if (p.to - p.from > seconds * 1000) out.push({ at: p.to - seconds * 1000, sound: 'count' });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// Rounds finished so far, for the log
export const roundsDone = (settings, elapsed) => phases(settings).filter(p => p.phase === 'work' && p.to <= elapsed).length;

export function clock(ms) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
