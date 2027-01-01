// The time zones an agent on another machine may name, as Herdr's runtime knows
// only this machine's. By hours from UTC in winter and when summer time adds
// one; a zone that isn't here stays unknown. Free of Herdr imports so the Node
// tests can load it.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const SPACES = /\s+/u;

// The last Sunday of March and of October, at 1:00 UTC everywhere.
const EUROPE = {
  '-1': 'Atlantic/Azores',
  0: 'Europe/London Europe/Dublin Europe/Lisbon Atlantic/Canary',
  1: `Europe/Amsterdam Europe/Andorra Europe/Belgrade Europe/Berlin
    Europe/Bratislava Europe/Brussels Europe/Budapest Europe/Copenhagen
    Europe/Gibraltar Europe/Ljubljana Europe/Luxembourg Europe/Madrid
    Europe/Malta Europe/Monaco Europe/Oslo Europe/Paris Europe/Podgorica
    Europe/Prague Europe/Rome Europe/San_Marino Europe/Sarajevo Europe/Skopje
    Europe/Stockholm Europe/Tirane Europe/Vaduz Europe/Vienna Europe/Warsaw
    Europe/Zagreb Europe/Zurich`,
  2: `Asia/Nicosia Europe/Athens Europe/Bucharest Europe/Helsinki Europe/Kiev
    Europe/Kyiv Europe/Riga Europe/Sofia Europe/Tallinn Europe/Vilnius`,
};
// The second Sunday of March and the first of November, at 2:00 on the clock.
const AMERICA = {
  '-9': 'America/Anchorage',
  '-8': 'America/Los_Angeles America/Tijuana',
  '-7': 'America/Boise America/Denver',
  '-6': 'America/Chicago',
  '-5': 'America/Detroit America/New_York America/Toronto',
  '-4': 'America/Halifax',
};
const FIXED = {
  '-10': 'Pacific/Honolulu',
  '-7': 'America/Phoenix',
  '-6': 'America/Costa_Rica America/Mexico_City',
  '-5': 'America/Bogota America/Lima America/Panama',
  '-3': 'America/Argentina/Buenos_Aires America/Buenos_Aires America/Sao_Paulo',
  0: 'UTC Etc/UTC GMT Etc/GMT Atlantic/Reykjavik',
  1: 'Africa/Lagos',
  2: 'Africa/Johannesburg',
  3: 'Africa/Nairobi Asia/Riyadh Europe/Istanbul Europe/Minsk Europe/Moscow',
  4: 'Asia/Dubai Asia/Tbilisi Asia/Yerevan',
  5: 'Asia/Karachi Asia/Tashkent',
  5.5: 'Asia/Calcutta Asia/Kolkata',
  6: 'Asia/Dhaka',
  7: 'Asia/Bangkok Asia/Ho_Chi_Minh Asia/Jakarta Asia/Saigon',
  8: 'Asia/Hong_Kong Asia/Kuala_Lumpur Asia/Manila Asia/Shanghai Asia/Singapore Asia/Taipei Australia/Perth',
  9: 'Asia/Seoul Asia/Tokyo',
  10: 'Australia/Brisbane',
};

// The first Sunday on or after a day, at midnight UTC.
const sundayFrom = (year, month, day) => {
  const at = Date.UTC(year, month, day);
  return at + ((7 - new Date(at).getUTCDay()) % 7) * DAY_MS;
};
const isEuropeanSummer = (at, year) =>
  at >= sundayFrom(year, 2, 25) + HOUR_MS &&
  at < sundayFrom(year, 9, 25) + HOUR_MS;
const isAmericanSummer = (at, year, hours) =>
  at >= sundayFrom(year, 2, 8) + (2 - hours) * HOUR_MS &&
  at < sundayFrom(year, 10, 1) + (1 - hours) * HOUR_MS;

const ZONES = new Map(
  [
    [EUROPE, isEuropeanSummer],
    [AMERICA, isAmericanSummer],
    [FIXED, () => false],
  ].flatMap(([table, isSummer]) =>
    Object.entries(table).flatMap(([hours, names]) =>
      names
        .split(SPACES)
        .map((name) => [name, { hours: Number(hours), isSummer }]),
    ),
  ),
);
export const ZONE_NAMES = ZONES.keys().toArray();

// How far a zone's clock is ahead of UTC at a time, or null when it is unknown.
export const offsetOf = (name, at) => {
  const zone = ZONES.get(name);
  if (!zone) return null;
  const { hours, isSummer } = zone;
  const year = new Date(at).getUTCFullYear();
  return (hours + (isSummer(at, year, hours) ? 1 : 0)) * HOUR_MS;
};
