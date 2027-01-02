// What each agent last said, read from its screen now and then and kept only
// in memory. Free of Herdr imports so the Node tests can load it.
import { isCutOff, limitIn } from './stops.js';
import { linesOf, summaryOf } from './summary.js';

// How many of the last rows are read: few first, as each costs time, then, when
// they don't say, the most Herdr gives at once.
const ROWS = [60, 128];
// An agent draws its last words just after it says it is done.
const SETTLE_MS = 700;
// When a screen is read again: a working agent says new things, and a recap
// comes some minutes after the end.
const AGAIN_WORKING_MS = 30_000;
const AGAIN_MS = 120_000;
// One that stopped this long ago says nothing new until it works again.
const QUIET_MS = 900_000;
// One that starts work has said nothing yet; after a while it is read like any
// other.
const AGAIN_SILENT_MS = 4_000;
const SILENT_MS = 60_000;

// How long until a screen is read again, `age` after its agent's status changed.
const waitOf = ({ age, hasScreen, isCut, limit, said, status }) => {
  if (status === 'working') {
    return said || age > SILENT_MS ? AGAIN_WORKING_MS : AGAIN_SILENT_MS;
  }
  // One without a screen yet, as on a machine still connecting, may get one, and
  // a limit, an error or a question can go from the screen without a word
  // (/clear).
  const isOver = !limit && !isCut && !said?.isQuestion;
  return hasScreen && isOver && age > QUIET_MS ? Infinity : AGAIN_MS;
};

const isSame = (a, b) =>
  a.said?.text === b.said?.text &&
  a.said?.isQuestion === b.said?.isQuestion &&
  Boolean(a.limit) === Boolean(b.limit) &&
  Boolean(a.isCut) === b.isCut &&
  a.limit?.resets === b.limit?.resets &&
  a.limit?.resumes === b.limit?.resumes;

const NOTHING = { hasScreen: false, isCut: false, limit: null, said: null };

// `read` is Herdr's terminalRows(terminal, from, count).
export const createMessages = (read) => {
  const known = new Map();
  let wanted = [];

  const look = (address, status) => {
    try {
      const total = read(address, 0, 1)?.total;
      if (!total) return NOTHING;
      let best = null;
      let isCut = false;
      let limit = null;
      for (const [i, count] of ROWS.entries()) {
        // The first ones already had them all.
        if (i > 0 && total <= ROWS[i - 1]) break;
        const screen = read(address, Math.max(0, total - count), count);
        const lines = screen ? linesOf(screen.rows) : [];
        const said = summaryOf(lines, status);
        limit ??= limitIn(lines, status);
        isCut ||= isCutOff(lines, status);
        if (said?.isSure) return { hasScreen: true, isCut, limit, said };
        best = said ?? best;
      }
      return { hasScreen: true, isCut, limit, said: best };
    } catch {
      // Gone meanwhile.
      return NOTHING;
    }
  };

  return {
    // Whether an error cut the agent off (isCutOff, stops.js).
    isCut: (address) => known.get(address)?.isCut === true,
    // The usage limit that stopped the agent (limitIn, stops.js), or null.
    limitOf: (address) => known.get(address)?.limit ?? null,
    of: (address) => known.get(address)?.said ?? null,
    // Reads the screen that has been due the longest, one at a time so drawing
    // never waits long; true when it says something new.
    tick: (now) => {
      const [due] = wanted
        .filter(({ address }) => known.get(address).next <= now)
        .toSorted(
          (a, b) => known.get(a.address).next - known.get(b.address).next,
        );
      if (!due) return false;
      const entry = known.get(due.address);
      const { hasScreen, isCut, limit, said } = look(due.address, due.status);
      const isNew = !isSame(entry, { isCut, limit, said });
      entry.isCut = isCut;
      entry.limit = limit;
      entry.said = said;
      const age = now - entry.at;
      entry.next =
        now +
        waitOf({
          age,
          hasScreen,
          isCut,
          limit,
          said,
          status: due.status,
        });
      return isNew;
    },
    // The agents whose messages may be shown, each with its status and since
    // when. One that changed, perhaps while its machine was away, is read again
    // soon; one that is gone is forgotten.
    want: (list, now) => {
      wanted = list;
      const listed = new Set(list.map(({ address }) => address));
      for (const address of known.keys()) {
        if (!listed.has(address)) known.delete(address);
      }
      for (const { address, since = null, status } of list) {
        const entry = known.get(address);
        const state = `${status === 'done' ? 'idle' : status} ${since}`;
        if (!entry)
          known.set(address, { at: now, next: now, said: null, state });
        else if (entry.state !== state) {
          entry.at = now;
          entry.state = state;
          entry.next = now + SETTLE_MS;
          // Going on answers what it asked.
          if (status === 'working' && entry.said) {
            entry.said = { ...entry.said, isQuestion: false };
          }
        }
      }
    },
  };
};
