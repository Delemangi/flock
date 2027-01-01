// When an agent that ran out of usage can go on, from the words Claude Code
// prints ("9:40pm", "Jan 1, 2027, 8pm", on a Mac "Jan 1, 2027 at 8pm"), and how
// its row says so. Free of Herdr imports so the Node tests can load it.

const DAY_MS = 86_400_000;
const HALF_YEAR_MS = 180 * DAY_MS;
// Closer than this, a clock time is clear without its day.
const SOON_MS = 12 * 3_600_000;
// One that goes on by itself may take a while to start again.
const RESUME_MS = 10 * 60_000;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const WHEN =
  /^(?:(?<month>[A-Z][a-z]{2}) (?<day>\d{1,2})(?:, (?<year>\d{4}))?(?:,| at) )?(?<hour>\d{1,2})(?::(?<minute>\d{2}))?(?<half>am|pm)$/u;

const pad = (n) => String(n).padStart(2, '0');

// The time the words name, given when the agent stopped: a time alone is the
// next one after that. Null when they can't be read.
export const resetAt = (words, stoppedAt) => {
  const found = WHEN.exec(words)?.groups;
  if (!found) return null;
  const hour = (Number(found.hour) % 12) + (found.half === 'pm' ? 12 : 0);
  const at = new Date(stoppedAt);
  at.setHours(hour, Number(found.minute ?? 0), 0, 0);
  if (!found.month) {
    if (at.getTime() < stoppedAt) at.setDate(at.getDate() + 1);
    return at.getTime();
  }
  const month = MONTHS.indexOf(found.month);
  if (month === -1) return null;
  at.setFullYear(
    Number(found.year ?? at.getFullYear()),
    month,
    Number(found.day),
  );
  // Without a year, January is next year's when it stopped in December, and
  // December last year's when it was first seen in January.
  if (!found.year && at.getTime() < stoppedAt - HALF_YEAR_MS) {
    at.setFullYear(at.getFullYear() + 1);
  } else if (!found.year && at.getTime() > stoppedAt + HALF_YEAR_MS) {
    at.setFullYear(at.getFullYear() - 1);
  }
  return at.getTime();
};

// The day a time is on, unless it is today: "Fri", or "Jan 9" when that is a
// week off or more.
const dayOf = (at, now) => {
  const days = Math.round(
    (new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) /
      DAY_MS,
  );
  if (days === 0) return null;
  const date = new Date(at);
  return days > 0 && days < 7
    ? DAYS[date.getDay()]
    : `${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

// When an agent that a limit stopped at `since` can be told to go on, or null
// when that can't be read. One that goes on by itself gets a while to.
export const freeAt = (limit, since) => {
  const at = resetAt(limit.resets, since);
  if (at === null) return null;
  return limit.resumes ? at + RESUME_MS : at;
};

// What a row says of a limit (`limitIn`, summary.js): `short` in place of its
// time, `tip` on hover. Null without one.
export const limitNote = (limit, { now, since }) => {
  if (!limit) return null;
  const at = resetAt(limit.resets, since);
  if (at === null) return { short: 'limit', tip: 'Out of usage' };
  if (now >= freeAt(limit, since)) {
    return {
      short: 'limit over',
      tip: 'Stopped by a usage limit that is over; tell it to go on',
    };
  }
  const date = new Date(at);
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const day = dayOf(at, now);
  const until = [day, clock].filter(Boolean).join(' ');
  return {
    short: `limit ${at - now < SOON_MS ? clock : (day ?? clock)}`,
    tip: `Out of usage until ${until}${limit.resumes ? ', then goes on by itself' : ''}`,
  };
};
