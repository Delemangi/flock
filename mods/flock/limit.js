// When an agent that ran out of usage can go on, from the words it prints
// (Claude Code's "9:40pm", "Jan 1, 2027, 8pm", on a Mac "Jan 1, 2027 at 8pm",
// Codex's "Jan 1st, 2027 8:00 PM", OpenCode's "8:00 PM today"), and how its row
// says so. Free of Herdr imports so the Node tests can load it.

import { offsetOf } from './zones.js';

const MINUTE_MS = 60_000;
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
const DAY =
  /^(?<month>[A-Z][a-z]{2}) (?<day>\d{1,2})(?:nd|rd|st|th)?(?:, (?<year>\d{4}))?(?:,| at)? /u;
const CLOCK =
  /^(?<hour>\d{1,2})(?::(?<minute>\d{2}))? ?(?<half>[ap]m)(?: today)?$/iu;
const partsOf = (words) => {
  const day = DAY.exec(words);
  const clock = CLOCK.exec(words.slice(day?.[0].length ?? 0));
  return clock && { ...day?.groups, ...clock.groups };
};

// How far this machine's clock is ahead of UTC at a time.
const hereAhead = (at) => -new Date(at).getTimezoneOffset() * MINUTE_MS;

const pad = (n) => String(n).padStart(2, '0');

// The time the words name, given when the agent stopped: a time alone is the
// next one after that. Null when they can't be read. `ahead` is how far the
// clock they are of is ahead of UTC at a time; this machine's without it.
export const resetAt = (words, stoppedAt, ahead = hereAhead) => {
  const found = words && partsOf(words);
  if (!found) return null;
  const hour =
    (Number(found.hour) % 12) + (found.half.toLowerCase() === 'pm' ? 12 : 0);
  // That clock's time, kept as if it were UTC.
  const stopped = stoppedAt + ahead(stoppedAt);
  const at = new Date(stopped);
  at.setUTCHours(hour, Number(found.minute ?? 0), 0, 0);
  if (found.month) {
    const month = MONTHS.indexOf(found.month);
    if (month === -1) return null;
    at.setUTCFullYear(
      Number(found.year ?? at.getUTCFullYear()),
      month,
      Number(found.day),
    );
    // Without a year, January is next year's when it stopped in December, and
    // December last year's when it was first seen in January.
    if (!found.year && at.getTime() < stopped - HALF_YEAR_MS) {
      at.setUTCFullYear(at.getUTCFullYear() + 1);
    } else if (!found.year && at.getTime() > stopped + HALF_YEAR_MS) {
      at.setUTCFullYear(at.getUTCFullYear() - 1);
    }
  } else if (at.getTime() < stopped) at.setUTCDate(at.getUTCDate() + 1);
  const shown = at.getTime();
  // Near a change of the clock the first guess can be on its other side.
  return shown - ahead(shown - ahead(shown));
};

// The clock a limit's time is of. An agent on this machine has this one's; one
// elsewhere (`isRemote`) names its zone, and one not known can't be compared
// with the time here.
const clockOf = ({ isRemote, zone }) => {
  if (!isRemote || !zone) return { ahead: hereAhead, isKnown: true };
  const isKnown = offsetOf(zone, 0) !== null;
  return {
    ahead: isKnown ? (at) => offsetOf(zone, at) : hereAhead,
    isKnown,
  };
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
// when that isn't known. One that goes on by itself gets a while to.
export const freeAt = (limit, since) => {
  const { ahead, isKnown } = clockOf(limit);
  const at = isKnown ? resetAt(limit.resets, since, ahead) : null;
  if (at === null) return null;
  return limit.resumes ? at + RESUME_MS : at;
};

// What a row says of an agent that an error cut off.
export const CUT_OFF = {
  short: 'cut off',
  tip: 'Stopped by an error before it was done; tell it to go on',
};

// What a row says of a limit (`limitIn`, stops.js): `short` in place of its
// time, `tip` on hover. Null without one.
export const limitNote = (limit, { now, since }) => {
  if (!limit) return null;
  const { ahead, isKnown } = clockOf(limit);
  const at = resetAt(limit.resets, since, ahead);
  if (at === null) return { short: 'limit', tip: 'Out of usage' };
  if (isKnown && now >= freeAt(limit, since)) {
    return {
      short: 'limit over',
      tip: 'Stopped by a usage limit that is over; tell it to go on',
    };
  }
  const date = new Date(at);
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const day = dayOf(at, now);
  const until = [day, clock].filter(Boolean).join(' ');
  const where = isKnown ? '' : ` (${limit.zone})`;
  return {
    short: `limit ${Math.abs(at - now) < SOON_MS ? clock : (day ?? clock)}`,
    tip: `Out of usage until ${until}${where}${limit.resumes ? ', then goes on by itself' : ''}`,
  };
};
