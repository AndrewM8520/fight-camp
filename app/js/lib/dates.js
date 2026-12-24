// Dates are stored as local 'YYYY-MM-DD' strings. toISOString() would give the UTC
// date, which files anything logged in a Sydney morning under yesterday.

export function localISO(d) {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function todayISO() { return localISO(new Date()); }

// Midday, so a daylight-saving change can never move it to a different day
export function toDate(iso) { return new Date(iso + 'T12:00:00'); }

export function addDays(iso, n) {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return localISO(d);
}

export function daysBetween(from, to) {
  return Math.round((toDate(to) - toDate(from)) / 86400000);
}

export function weekday(iso) { return toDate(iso).getDay(); }

// Weeks run Monday to Sunday
export function weekStart(iso) { return addDays(iso, -((weekday(iso) + 6) % 7)); }

export function weekDates(monday) { return Array.from({ length: 7 }, (_, i) => addDays(monday, i)); }

const format = (iso, options) => toDate(iso).toLocaleDateString('en-AU', options);
export const formatShort = iso => format(iso, { day: 'numeric', month: 'short' });
export const formatWeekday = iso => format(iso, { weekday: 'long' });
export const formatFull = iso => format(iso, { weekday: 'long', day: 'numeric', month: 'long' });
export const formatMonth = iso => format(iso, { month: 'long', year: 'numeric' });

export function relativeDay(iso, today) {
  const days = daysBetween(today, iso);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
