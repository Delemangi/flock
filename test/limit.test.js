import assert from 'node:assert/strict';
import { test } from 'node:test';

import { freeAt, limitNote, resetAt } from '../mods/flock/limit.js';

const on = (...parts) => new Date(...parts).getTime();
const STOPPED = on(2_026, 11, 31, 19, 18);

test('the time a limit names, from when the agent stopped', () => {
  assert.equal(resetAt('9:40pm', STOPPED), on(2_026, 11, 31, 21, 40));
  assert.equal(resetAt('12am', STOPPED), on(2_027, 0, 1));
  assert.equal(resetAt('12:30pm', STOPPED), on(2_027, 0, 1, 12, 30));
  assert.equal(resetAt('Jan 1, 2027, 8pm', STOPPED), on(2_027, 0, 1, 20));
  assert.equal(resetAt('Jan 2, 8pm', STOPPED), on(2_027, 0, 2, 20));
  assert.equal(resetAt('Dec 31, 11pm', STOPPED), on(2_026, 11, 31, 23));
  assert.equal(resetAt('Dec 29, 8pm', STOPPED), on(2_026, 11, 29, 20));
  // As Claude Code writes them on a Mac.
  assert.equal(resetAt('Jan 2 at 11pm', STOPPED), on(2_027, 0, 2, 23));
  assert.equal(
    resetAt('Jan 1, 2027 at 8:30pm', STOPPED),
    on(2_027, 0, 1, 20, 30),
  );
  // The month's last day when it stopped, a shorter month after.
  assert.equal(resetAt('Feb 3, 2027, 8am', STOPPED), on(2_027, 1, 3, 8));
  // First seen after the new year.
  assert.equal(
    resetAt('Dec 31, 8pm', on(2_027, 0, 1, 9)),
    on(2_026, 11, 31, 20),
  );
  // As Codex and OpenCode write them.
  assert.equal(resetAt('9:40 PM', STOPPED), on(2_026, 11, 31, 21, 40));
  assert.equal(
    resetAt('Jan 3rd, 2027 2:54 AM', STOPPED),
    on(2_027, 0, 3, 2, 54),
  );
  assert.equal(resetAt('9:40 PM today', STOPPED), on(2_026, 11, 31, 21, 40));
  assert.equal(resetAt('Jan 2, 2:54 AM', STOPPED), on(2_027, 0, 2, 2, 54));
  assert.equal(resetAt(null, STOPPED), null);
  assert.equal(resetAt('soon', STOPPED), null);
  assert.equal(resetAt('Foo 1, 8pm', STOPPED), null);
});

const at = (now, limit) => limitNote(limit, { now, since: STOPPED });

test('what a row says of it', () => {
  const evening = { resets: '9:40pm', resumes: false };
  assert.equal(at(STOPPED, null), null);
  assert.deepEqual(at(STOPPED + 60_000, evening), {
    short: 'limit 21:40',
    tip: 'Out of usage until 21:40',
  });
  assert.equal(at(on(2_026, 11, 31, 21, 40), evening).short, 'limit over');
  // Days later it is still over, not waiting for the next evening.
  assert.equal(at(on(2_027, 0, 3, 9), evening).short, 'limit over');
  assert.equal(at(STOPPED, { resets: 'soon' }).short, 'limit');
});

const day = (resets) => at(STOPPED, { resets, resumes: false });

test('another day is named', () => {
  assert.deepEqual(day('Jan 1, 2027, 8pm'), {
    short: 'limit Fri',
    tip: 'Out of usage until Fri 20:00',
  });
  assert.equal(day('Jan 9, 8pm').short, 'limit Jan 9');
  // Past midnight, but soon.
  assert.deepEqual(day('12:59am'), {
    short: 'limit 00:59',
    tip: 'Out of usage until Fri 00:59',
  });
});

test("another machine's time zone counts", () => {
  const stopped = Date.UTC(2_026, 11, 31, 18, 18);
  const free = (limit) =>
    freeAt({ isRemote: true, resumes: false, ...limit }, stopped);
  assert.equal(
    free({ resets: '9pm', zone: 'UTC' }),
    Date.UTC(2_026, 11, 31, 21),
  );
  assert.equal(
    free({ resets: '9pm', zone: 'Asia/Tokyo' }),
    Date.UTC(2_027, 0, 1, 12),
  );
  // In summer time by then.
  assert.equal(
    free({ resets: 'Apr 1, 2027, 8pm', zone: 'America/New_York' }),
    Date.UTC(2_027, 3, 2),
  );
  // Here, its own words are right whatever they name.
  const here = { isRemote: false, resets: '9:40pm', zone: 'UTC' };
  assert.equal(freeAt(here, STOPPED), on(2_026, 11, 31, 21, 40));
});

test('a zone it does not know is never over', () => {
  const limit = { isRemote: true, resets: '9:40pm', zone: 'Mars/Olympus' };
  assert.equal(freeAt(limit, STOPPED), null);
  assert.deepEqual(at(on(2_026, 11, 31, 23), limit), {
    short: 'limit 21:40',
    tip: 'Out of usage until 21:40 (Mars/Olympus)',
  });
  assert.equal(at(on(2_027, 0, 5, 9), limit).short, 'limit Dec 31');
});

test('one that goes on by itself gets a while to', () => {
  const waits = { resets: '9:40pm', resumes: true };
  assert.equal(
    at(STOPPED, waits).tip,
    'Out of usage until 21:40, then goes on by itself',
  );
  assert.equal(freeAt(waits, STOPPED), on(2_026, 11, 31, 21, 50));
  assert.equal(freeAt({ resets: 'soon' }, STOPPED), null);
  assert.equal(at(on(2_026, 11, 31, 21, 45), waits).short, 'limit 21:40');
  assert.equal(at(on(2_026, 11, 31, 21, 50), waits).short, 'limit over');
});
