// The morning check-in: data.checkins = { 'YYYY-MM-DD': { sleep, feel, sore: ['Shins'] } }
import { addDays } from '../lib/dates.js';

export const FEELINGS = ['Wrecked', 'Rough', 'OK', 'Good', 'Fresh']; // saved as 1 to 5
export const AREAS = ['Neck', 'Shoulders', 'Arms', 'Hands', 'Ribs', 'Back', 'Hips', 'Quads', 'Hamstrings', 'Knees', 'Calves', 'Shins', 'Feet'];
const SHORT_NIGHT = 7;
const ENOUGH = 5; // mornings on each side before a comparison means anything

const mean = list => list.reduce((sum, x) => sum + x, 0) / list.length;

export function recovery(data, today, days = 28) {
  const mornings = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1))
    .map(iso => ({ iso, ...data.checkins?.[iso] })).filter(m => m.feel);
  const slept = mornings.filter(m => m.sleep);
  const short = slept.filter(m => m.sleep < SHORT_NIGHT), long = slept.filter(m => m.sleep >= SHORT_NIGHT);
  const sore = new Map();
  for (const area of mornings.flatMap(m => m.sore || [])) sore.set(area, (sore.get(area) || 0) + 1);
  return {
    mornings,
    averageSleep: slept.length ? mean(slept.map(m => m.sleep)) : null,
    // How you felt after short and long nights, only once there's enough of both to compare
    bySleep: short.length >= ENOUGH && long.length >= ENOUGH ? { short: mean(short.map(m => m.feel)), long: mean(long.map(m => m.feel)) } : null,
    sore: [...sore].map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count),
  };
}
