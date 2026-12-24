// The calendar format wants lines under 75 characters, continued with a leading space
const fold = line => line.replace(/.{73}(?=.)/g, '$&\r\n ');

// A calendar file with one repeating reminder. A phone's calendar can notify you every day
// without the app needing a server.
export function reminderFile({ time, startISO, url, now = new Date() }) {
  const stamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const link = url ? '\\n\\nOpen: ' + url : '';
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fight Camp//Check-in//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:daily-checkin@fightcamp.andrew', // unchanged since v1, so re-adding replaces the old reminder
    'DTSTAMP:' + stamp,
    // No time zone, so it follows the phone's local time when you travel
    `DTSTART:${startISO.replace(/-/g, '')}T${time.replace(':', '')}00`,
    'DURATION:PT5M',
    'RRULE:FREQ=DAILY',
    "SUMMARY:Open today's flower",
    `DESCRIPTION:30 seconds: tick your habits and mark today's training done.${link}`,
    ...(url ? ['URL:' + url] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Fight Camp check-in', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
