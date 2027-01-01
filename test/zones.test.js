import assert from 'node:assert/strict';
import { test } from 'node:test';

import { offsetOf, ZONE_NAMES } from '../mods/flock/zones.js';

const HOUR_MS = 3_600_000;

// What Node's own time zone data says.
const offsetIn = (format, at) => {
  const { day, hour, minute, month, year } = Object.fromEntries(
    format.formatToParts(at).map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(year, month - 1, day, hour, minute) - at;
};

test('every zone agrees with the real one, summer time included', () => {
  const start = Date.UTC(2_026, 11, 1);
  for (const timeZone of ZONE_NAMES) {
    const format = new Intl.DateTimeFormat('en-US', {
      day: 'numeric',
      hour: 'numeric',
      hourCycle: 'h23',
      minute: 'numeric',
      month: 'numeric',
      timeZone,
      year: 'numeric',
    });
    const wrong = Array.from(
      { length: 400 * 8 },
      (_, i) => start + i * 3 * HOUR_MS,
    )
      .filter((at) => offsetIn(format, at) !== offsetOf(timeZone, at))
      .map((at) => new Date(at).toISOString());
    assert.deepEqual(wrong, [], timeZone);
  }
});

test('a zone it does not know stays unknown', () => {
  assert.equal(offsetOf('Mars/Olympus', 0), null);
  assert.equal(offsetOf(null, 0), null);
});
