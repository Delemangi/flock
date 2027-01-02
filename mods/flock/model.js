// What the pane shows and in what order: the view settings, filters, groups
// (machine, then space by default), each group's counts and each row's text.
// Free of Herdr imports so the Node tests can load it.

const RANK = { blocked: 4, done: 3, idle: 1, working: 2 };
export const STATUSES = ['blocked', 'done', 'working', 'idle'];
export const STATUS_NAMES = {
  blocked: 'Needs you',
  done: 'Done',
  idle: 'Idle',
  working: 'Working',
};

export const GROUPS = [
  { id: 'machine', label: 'Machine' },
  { id: 'space', label: 'Space' },
  { id: 'program', label: 'Program' },
  { id: 'status', label: 'Status' },
  { id: 'none', label: 'Nothing' },
];

export const SORTS = [
  { id: 'urgency', label: 'Needs you first' },
  { id: 'recent', label: 'Last change' },
  { id: 'name', label: 'Name' },
  { id: 'opened', label: 'Space order' },
];

// Idle agents left alone this long go under one "N idle" row in their group.
export const TUCKS = [
  { id: 'off', label: 'Never', ms: null },
  { id: '1h', label: 'After an hour', ms: 3_600_000 },
  { id: '1d', label: 'After a day', ms: 86_400_000 },
];

const LOCAL_NAME = 'This computer';

const DEFAULT_VIEW = {
  chips: true,
  group: 'machine',
  helpers: true,
  hiddenMachines: [],
  hiddenStatuses: [],
  inner: 'space',
  sort: 'urgency',
  tuck: '1h',
};

const ids = (list) => new Set(list.map((item) => item.id));
const GROUP_IDS = ids(GROUPS);
const SORT_IDS = ids(SORTS);
const TUCK_IDS = ids(TUCKS);

const pick = (value, allowed, fallback) =>
  allowed.has(value) ? value : fallback;

const strings = (value, allowed = null) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((item) => typeof item === 'string')
            .filter((item) => !allowed || allowed.includes(item)),
        ),
      ]
    : [];

// What Flock remembers of an agent: its state and since when (`at`), whether it
// has finished unseen (`done`), and when the person looked at it then
// (`viewed`). Done and idle are one state, as looking isn't the agent doing
// anything. The same entry back when nothing changed.
export const stampOf = (entry, status, now) => {
  const isDone = status === 'done';
  const state = isDone ? 'idle' : status;
  if (entry?.s !== state) return { at: now, done: isDone, s: state };
  if (Boolean(entry.done) === isDone) return entry;
  return { ...entry, done: isDone, ...(!isDone && { viewed: now }) };
};

// The view as kept in Herdr's shared values, with anything unknown or missing
// back at its default. The second level stays as chosen, also while the first
// one leaves no place for it, so it is back once there is.
export const storedView = (value) => {
  const view = value && typeof value === 'object' ? value : {};
  return {
    chips: view.chips !== false,
    group: pick(view.group, GROUP_IDS, DEFAULT_VIEW.group),
    helpers: view.helpers !== false,
    hiddenMachines: strings(view.hiddenMachines),
    hiddenStatuses: strings(view.hiddenStatuses, STATUSES),
    inner: pick(view.inner, GROUP_IDS, DEFAULT_VIEW.inner),
    sort: pick(view.sort, SORT_IDS, DEFAULT_VIEW.sort),
    tuck: pick(view.tuck, TUCK_IDS, DEFAULT_VIEW.tuck),
  };
};

// The view as drawn: the second level is never the first one.
export const normalizeView = (value) => {
  const view = storedView(value);
  const isUnused = view.group === 'none' || view.inner === view.group;
  return isUnused ? { ...view, inner: 'none' } : view;
};

// The machine an agent runs on: the prefix of a remote address ("vps/t7"),
// '' for this computer.
export const machineOf = (agent) => {
  const address = String(agent?.address ?? '');
  const slash = address.indexOf('/');
  return slash === -1 ? '' : address.slice(0, slash);
};

export const machineName = (key) => (key === '' ? LOCAL_NAME : key);

// A title without what agents put before it: a status glyph or spinner and
// the separator after it ("✦ Working", "⠋ - Thinking"), Codex's "[ ! ] ", or
// OpenCode's "OC | ".
const PROGRAM_MARK = /^(?:\[ [!.] \]|OC \|) /u;
const LEADING_MARKS = /^[^\p{Letter}\p{Number}[("'@~/.\\]+/u;
export const cleanTitle = (title = '') =>
  String(title).replace(PROGRAM_MARK, '').replace(LEADING_MARKS, '').trim();

const AUTO_TAB = /^\d+$/u;
const PATH = /^(?:[~/]|[A-Za-z]:\\)/u;
// A shell's "me@host: ~/code", or an account's bare "me@example.com".
const AT_HOST = /^[^\s@]+@[^\s/:@~]+(?::?\s*(?:[/~]|[a-z]:\\)|:?$)/iu;

// Whether a title says something about the work, not only which program or
// folder it is.
const tellingTitle = (title, agent) => {
  if (!title || PATH.test(title) || AT_HOST.test(title)) return false;
  const lower = title.toLowerCase();
  const program = agent.program ?? {};
  return (
    lower !== String(program.name ?? '').toLowerCase() &&
    lower !== String(program.key ?? '').toLowerCase() &&
    title !== agent.address
  );
};

// The agent's own title when it says something, else null.
export const agentTitle = (agent) => {
  const title = cleanTitle(agent.title);
  return tellingTitle(title, agent) ? title : null;
};

// A row's name: the pane's name, a tab someone named, the agent's own
// title, else its program.
const givenName = (agent) => {
  if (agent.pane_name) return String(agent.pane_name);
  const tab = String(agent.tab_name ?? '');
  return tab && !AUTO_TAB.test(tab) ? tab : null;
};
export const agentName = (agent) =>
  givenName(agent) ??
  agentTitle(agent) ??
  String(agent.program?.name || agent.app || agent.address);

const programKey = (agent) =>
  String(agent.program?.key || agent.app || 'agent');
const programLabel = (agent) =>
  String(agent.program?.name || agent.app || 'Agent');

// What a search box query matches: every word somewhere in the row.
const haystack = (agent) =>
  [
    agentName(agent),
    agent.space_name,
    agent.tab_name,
    agent.pane_name,
    cleanTitle(agent.title),
    agent.program?.name,
    agent.app,
    machineName(machineOf(agent)),
    STATUS_NAMES[agent.status],
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

const SPACES = /\s+/u;

// `about`: more to look through, such as its branch and what it last said.
export const matchesQuery = (agent, query = '', about = '') => {
  const words = String(query).toLowerCase().split(SPACES).filter(Boolean);
  if (words.length === 0) return true;
  const text = `${haystack(agent)} ${about.toLowerCase()}`;
  return words.every((word) => text.includes(word));
};

// A helper's status as its parent's row shows it. One with a pane of its own
// is listed and keeps its status; one without reports to its parent, so its
// "done" is the parent's news, and an error needs the person.
export const helperStatus = (terminal, listed) => {
  if (listed.has(terminal.address)) return listed.get(terminal.address);
  const status = terminal.status;
  if (status === 'error') return 'blocked';
  if (status === 'done') return 'idle';
  return STATUSES.includes(status) ? status : 'idle';
};

// What a helper's row says.
export const helperLabel = ({ address, name, program, template }) =>
  String(name || template || program?.name || address);

// An agent's live helpers, depth first, each with the tree lines before it.
export const helperTree = (terminals, address, lead = []) => {
  const kids = terminals.filter(
    (t) => t.parent === address && t.state === 'live',
  );
  return kids.flatMap((kid, index) => {
    const last = index === kids.length - 1;
    return [
      { lines: [...lead, last ? 'end' : 'mid'], terminal: kid },
      ...helperTree(terminals, kid.address, [...lead, last ? '' : 'bar']),
    ];
  });
};

// Where each tab is: its space and its place there, from Herdr's spaces().
const tabsOf = (spaces) =>
  new Map(
    spaces.flatMap((space) =>
      (space.tabs ?? []).map((tab) => [
        tab.id,
        {
          space: space.id,
          space_name: space.name,
          tab: tab.id,
          tab_index: tab.index,
          tab_name: tab.name,
        },
      ]),
    ),
  );

const reports = (t) => t.state === 'live' && Boolean(t.status);

// Helpers without a pane that no agent's row shows: started from a plain
// terminal, say. Each in the shape of agents(), in its starter's tab, with a
// null pane.
export const loneHelpers = ({
  agents = [],
  on = null,
  panes = [],
  spaces = [],
  terminals = [],
}) => {
  const listed = new Set(agents.map((a) => a.address));
  const byAddress = new Map(terminals.map((t) => [t.address, t]));
  const tabOfTerminal = new Map(panes.map((p) => [p.terminal, p.tab]));
  const tabs = tabsOf(spaces);
  // The tab its first starter is in, or null when an agent on the way up shows
  // it already or no pane is at the top. An agent shows only what live
  // terminals link to it.
  const homeOf = (terminal) => {
    const seen = new Set();
    let { parent } = terminal;
    let isLinked = true;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const starter = byAddress.get(parent);
      isLinked &&= starter?.state === 'live';
      if (isLinked && (listed.has(parent) || reports(starter))) return null;
      if (tabOfTerminal.has(parent)) {
        return tabs.get(tabOfTerminal.get(parent)) ?? null;
      }
      parent = starter?.parent;
    }
    return null;
  };
  return terminals
    .filter((t) => t.parent && reports(t) && !listed.has(t.address))
    .flatMap((t) => {
      const home = homeOf(t);
      if (!home) return [];
      return {
        ...home,
        address: t.address,
        app: t.report?.app ?? null,
        focused: t.address === on,
        pane: null,
        pane_name: t.name || t.template || null,
        pinned: false,
        program: t.program ?? {},
        seq: 0,
        since: t.status_ms ?? null,
        // No agent passes its news on, so a finished one says so itself.
        status: t.status === 'done' ? 'done' : helperStatus(t, new Map()),
        title: t.title ?? '',
      };
    });
};

const emptyCounts = () => ({ blocked: 0, done: 0, idle: 0, working: 0 });

// A row's status for its group's counts and the filters: its own, or a
// helper's when that is more urgent.
export const rowStatus = (row) =>
  STATUSES.find((status) => RANK[status] === row.rank) ?? row.agent.status;

export const countStatuses = (rows) => {
  const counts = emptyCounts();
  for (const row of rows) {
    const status = rowStatus(row);
    if (Object.hasOwn(counts, status)) counts[status] += 1;
  }
  return counts;
};

const byText = (a, b) => (a < b ? -1 : Number(a > b));

const COMPARE = {
  name: (x, y) =>
    byText(x.name.toLowerCase(), y.name.toLowerCase()) || x.index - y.index,
  opened: (x, y) => x.index - y.index,
  recent: (x, y) =>
    (y.since ?? 0) - (x.since ?? 0) || (y.agent.seq ?? 0) - (x.agent.seq ?? 0),
  // Finished ones count as the rest: looking at one turns it idle, which must
  // not move it.
  urgency: (x, y) =>
    Number(y.rank === RANK.blocked) - Number(x.rank === RANK.blocked) ||
    COMPARE.recent(x, y),
};

// Where a row goes for one grouping: its group's key, name and order.
const groupOf = (row, kind) => {
  const { agent } = row;
  switch (kind) {
    case 'machine': {
      const key = machineOf(agent);
      return { key, label: machineName(key), order: key ? `1${key}` : '0' };
    }
    case 'program': {
      const label = programLabel(agent);
      return { key: programKey(agent), label, order: label.toLowerCase() };
    }
    case 'space':
      return {
        key: String(agent.space),
        label: String(agent.space_name || agent.space),
        order: row.spaceOrder,
      };
    case 'status': {
      const own = rowStatus(row);
      const status = own === 'idle' && row.held ? 'done' : own;
      return {
        key: status,
        label: STATUS_NAMES[status] ?? status,
        order: -(RANK[status] ?? 0),
      };
    }
    default:
      return { key: '', label: '', order: 0 };
  }
};

const compareOrder = (a, b) =>
  typeof a.order === 'number' && typeof b.order === 'number'
    ? a.order - b.order
    : byText(String(a.order), String(b.order));

// `offline`: machines Herdr can't reach, which keep a group without agents.
const bucket = (rows, kind, offline = []) => {
  const groups = new Map(
    offline.map((key) => [
      key,
      { key, label: machineName(key), order: `1${key}`, rows: [] },
    ]),
  );
  for (const row of rows) {
    const where = groupOf(row, kind);
    const group = groups.get(where.key) ?? { ...where, rows: [] };
    group.rows.push(row);
    groups.set(where.key, group);
  }
  return Array.from(groups.values()).toSorted(compareOrder);
};

// The rows that share a key with another one, a list per key.
const alike = (rows, keyOf) =>
  Array.from(Map.groupBy(rows, keyOf).values()).filter(
    (same) => same.length > 1,
  );

const SLASHES = /[/\\]/u;
const folderName = (cwd) =>
  cwd ? String(cwd).split(SLASHES).findLast(Boolean) : null;

const tabOf = ({ agent }) => JSON.stringify([agent.space, agent.tab_index]);

// Rows in one tab that read the same say their folder, or, when that doesn't
// tell them apart, which pane of the tab they are in.
const tellPanesApart = (same, places) => {
  const folders = same.map((row) =>
    folderName(places.get(row.agent.pane)?.cwd),
  );
  const isTold =
    folders.every(Boolean) && new Set(folders).size === folders.length;
  for (const [i, row] of same.entries()) {
    const position = places.get(row.agent.pane)?.position ?? i + 1;
    if (isTold) row.place = folders[i];
    else row.place = row.agent.pane ? `pane ${position}` : 'no pane';
  }
};

// Rows that read the same and sit in different tabs say which tab; those in
// the same tab, which pane.
const tellApart = (rows, places) => {
  const sameNames = alike(rows, (row) => row.name);
  for (const same of sameNames) {
    const tabs = new Set(same.map((row) => row.agent.tab_index));
    for (const row of same) {
      if (tabs.size > 1 && row.agent.tab_index) {
        row.tab = `tab ${row.agent.tab_index}`;
      }
    }
    const sharing = alike(same, tabOf);
    for (const list of sharing) tellPanesApart(list, places);
  }
};

// Each pane's folder and its position in its tab, from Herdr's panes().
const placesOf = (panes) => {
  const counts = new Map();
  const places = new Map();
  for (const { cwd, pane, tab } of panes) {
    const position = (counts.get(tab) ?? 0) + 1;
    counts.set(tab, position);
    places.set(pane, { cwd, position });
  }
  return places;
};

// A group's rows, with long-idle ones split off and same-named rows told
// apart.
const finishRows = (rows, view, { now, places }) => {
  const sorted = rows.toSorted(COMPARE[view.sort]);
  const tuckMs = TUCKS.find((t) => t.id === view.tuck)?.ms ?? null;
  const tucked = [];
  const shown = [];
  for (const row of sorted) {
    const quiet =
      tuckMs !== null &&
      !row.freed &&
      row.agent.status === 'idle' &&
      row.rank <= RANK.idle &&
      row.since !== null &&
      now - Math.max(row.since, row.viewed ?? 0) > tuckMs;
    (quiet ? tucked : shown).push(row);
  }
  tellApart(rows, places);
  return { rows: shown, tucked };
};

const makeNode = ({ depth, group, id, kind }) => ({
  counts: countStatuses(group.rows),
  depth,
  id,
  key: group.key,
  kind,
  label: group.label,
  total: group.rows.length,
});

// The groups, nested one level when the view has a second grouping.
const buildGroups = (rows, view, context) => {
  if (view.group === 'none') {
    return [
      {
        ...makeNode({
          depth: 0,
          group: { key: '', label: '', rows },
          id: 'all',
          kind: 'none',
        }),
        ...finishRows(rows, view, context),
      },
    ];
  }
  const offline = view.group === 'machine' ? context.offline : [];
  return bucket(rows, view.group, offline).map((group) => {
    const id = `${view.group}:${group.key}`;
    const node = makeNode({ depth: 0, group, id, kind: view.group });
    if (view.inner === 'none')
      return { ...node, ...finishRows(group.rows, view, context) };
    // Long-idle agents go to one row at the end of the outer group, so a
    // space with nothing else going on takes no room.
    const tucked = [];
    const children = [];
    for (const sub of bucket(group.rows, view.inner)) {
      const finished = finishRows(sub.rows, view, context);
      tucked.push(...finished.tucked);
      if (finished.rows.length === 0) continue;
      children.push({
        ...makeNode({
          depth: 1,
          group: { ...sub, rows: finished.rows },
          id: `${id}/${view.inner}:${sub.key}`,
          kind: view.inner,
        }),
        rows: finished.rows,
        // A group of one goes without its header; the row names it.
        solo: finished.rows.length === 1,
        tucked: [],
      });
    }
    return { ...node, children, tucked: tucked.toSorted(COMPARE.recent) };
  });
};

// The id of every group `rows` make, drawn or not.
const groupIdsOf = (rows, view, offline) =>
  view.group === 'none'
    ? []
    : bucket(rows, view.group, offline).flatMap((group) => {
        const id = `${view.group}:${group.key}`;
        const inner =
          view.inner === 'none' ? [] : bucket(group.rows, view.inner);
        return [id, ...inner.map((sub) => `${id}/${view.inner}:${sub.key}`)];
      });

const levels = (view) => new Set([view.group, view.inner]);

const isSame = (a, b) =>
  String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// What a row says, most telling first: its space, unless a group or the name
// itself already says it, then its name; a name someone gave it goes before the
// space. `detail`: the tab or pane when two rows would read the same.
const withText = (row, view) => {
  const shown = levels(view);
  const space = String(row.agent.space_name ?? '');
  const saysSpace =
    space !== '' && !shown.has('space') && !isSame(space, row.name);
  const words = saysSpace ? [space, row.name] : [row.name];
  if (givenName(row.agent)) words.reverse();
  return {
    ...row,
    detail: [row.tab, row.place].filter(Boolean).join(' · ') || null,
    first: words[0],
    machine: shown.has('machine') ? null : machineOf(row.agent) || null,
    second: words[1] ?? null,
  };
};

// Rows tucked away under an outer group lose their inner group's header, so
// their text says it instead.
const mapRows = (node, view) =>
  node.children
    ? {
        ...node,
        children: node.children.map((child) => mapRows(child, view)),
        tucked: node.tucked.map((row) =>
          withText(row, { ...view, inner: 'none' }),
        ),
      }
    : {
        ...node,
        rows: node.rows.map((row) =>
          withText(row, node.solo ? { ...view, inner: 'none' } : view),
        ),
        tucked: node.tucked.map((row) => withText(row, view)),
      };

// The rows a folded group still shows: the one you're on. Without its inner
// group's header, a row's text says it instead.
export const focusedRows = (node, view) =>
  node.children
    ? [...node.children.flatMap((child) => child.rows), ...node.tucked]
        .filter((row) => row.here)
        .map((row) => withText(row, { ...view, inner: 'none' }))
    : [...node.rows, ...node.tucked].filter((row) => row.here);

export const flatRows = (nodes) =>
  nodes.flatMap((node) =>
    node.children
      ? [...flatRows(node.children), ...node.tucked]
      : [...node.rows, ...node.tucked],
  );

// The most urgent of an agent's helpers; one that is done is no news.
const helperRankOf = (helpers) =>
  Math.max(
    0,
    ...helpers.map((h) => RANK[h.status === 'done' ? 'idle' : h.status] ?? 0),
  );

// The one helper the person is on, drawn on its own.
const onlyHelper = (helpers, on) =>
  helpers
    .filter((h) => h.terminal.address === on)
    .map((h) => ({ ...h, lines: ['end'] }));

// Whether an agent that a usage limit stopped can go on since `free` (null: it
// can't yet, or none did) without the person having looked at it after that.
export const isFreed = (free, viewed) =>
  free !== null && (viewed === null || viewed === undefined || viewed < free);

// Each agent as a row, with its helpers and its urgency: its own status, or a
// helper's when that is more urgent (a helper's "done" is no news). `nested`:
// a helper with a pane of its own, which an agent's tree has too.
const toRows = ({
  aboutOf,
  agents,
  asksOf,
  cutOf = () => false,
  freeOf,
  held,
  on,
  sinceOf,
  terminals,
  view,
  viewedOf,
}) => {
  const listed = new Map(agents.map((a) => [a.address, a.status]));
  const asking = new Set(agents.filter((a) => asksOf(a)).map((a) => a.address));
  const trees = new Map(
    agents.map((a) => [a.address, helperTree(terminals, a.address)]),
  );
  const nested = new Set(
    Array.from(trees.values())
      .flat()
      .map((h) => h.terminal.address),
  );
  const spaceOrder = new Map();
  for (const a of agents) {
    if (!spaceOrder.has(a.space)) spaceOrder.set(a.space, spaceOrder.size);
  }
  return agents.map((agent, index) => {
    const helpers = (trees.get(agent.address) ?? []).map((h) => ({
      ...h,
      asks: asking.has(h.terminal.address),
      isListed: listed.has(h.terminal.address),
      status: helperStatus(h.terminal, listed),
    }));
    const isOn = (h) => h.terminal.address === on;
    return {
      about: aboutOf(agent),
      agent,
      // It stopped with a question the person hasn't answered.
      asks: asking.has(agent.address),
      // An error cut it off.
      cut: cutOf(agent),
      // Its usage limit is over, and the person hasn't been to it since.
      freed: isFreed(freeOf(agent), viewedOf(agent)),
      // Still grouped as finished, though looked at.
      held: agent.address === held,
      // With helpers switched off, only the one the person is on.
      helpers: view.helpers ? helpers : onlyHelper(helpers, on),
      // The person is on it or on one of its helpers.
      here: agent.focused || agent.address === on || helpers.some(isOn),
      index,
      name: agentName(agent),
      // Who in this row needs the person, by address: the agent, its helpers.
      needing: [
        ...(agent.status === 'blocked' ? [agent.address] : []),
        ...helpers
          .filter((h) => h.status === 'blocked')
          .map((h) => h.terminal.address),
      ],
      nested: nested.has(agent.address),
      rank: Math.max(RANK[agent.status] ?? 0, helperRankOf(helpers)),
      since: sinceOf(agent),
      spaceOrder: spaceOrder.get(agent.space),
      tree: helpers,
      viewed: viewedOf(agent),
    };
  });
};

const passes = (row, view, query) => {
  const { agent } = row;
  // A search looks through every agent, filtered out or not.
  // A helper without a pane has no row of its own, so it counts for its agent's.
  if (String(query).trim()) {
    return [
      '',
      ...row.tree
        .filter((h) => !h.isListed)
        .map((h) => helperLabel(h.terminal)),
    ].some((name) => matchesQuery(agent, query, `${row.about} ${name}`));
  }
  if (row.here || agent.pinned) return true;
  if (view.hiddenMachines.includes(machineOf(agent))) return false;
  return !view.hiddenStatuses.includes(rowStatus(row));
};

// The rows to draw. A helper with a pane of its own gets a row when it is
// pinned, or when a search finds it and not the agent it shows under.
const keptRows = (all, view, query) => {
  const kept = all.filter((row) => passes(row, view, query));
  const own = kept.filter((row) => !row.nested || row.agent.pinned);
  if (!String(query).trim()) return own;
  const under = new Set(
    own.flatMap((row) => row.helpers.map((h) => h.terminal.address)),
  );
  return kept.filter(
    (row) => own.includes(row) || !under.has(row.agent.address),
  );
};

// The rows as drawn: the pinned ones, then the rest in their groups.
const sections = (rows, { now, offline, places, view }) => {
  const pinned = rows.filter((row) => row.agent.pinned);
  tellApart(pinned, places);
  const others = rows.filter((row) => !row.agent.pinned);
  return {
    groups: buildGroups(others, view, { now, offline, places }).map((node) =>
      mapRows(node, view),
    ),
    // Always in space order, so each keeps its number (agent.select).
    pinned: pinned
      .toSorted(COMPARE.opened)
      .map((row) => withText(row, { group: 'none', inner: 'none' })),
  };
};

// Whether a row is put away with its tab (`away`: the tabs Herdr settled).
// Herdr brings a tab back when an agent in it finishes or needs the person; a
// helper without a pane it doesn't watch, so Flock does.
const isAway = (row, away) =>
  away.has(row.agent.tab) &&
  !row.here &&
  row.needing.length === 0 &&
  (Boolean(row.agent.pane) || row.agent.status !== 'done');

// The machines with agents and those Herdr can't reach, this computer first,
// each with its count.
const machineList = (agents, offline) => {
  const counts = new Map(offline.map((key) => [key, 0]));
  for (const agent of agents) {
    const key = machineOf(agent);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([key, count]) => ({ count, key, label: machineName(key) }))
    .toSorted(
      (a, b) => (a.key ? 1 : 0) - (b.key ? 1 : 0) || byText(a.key, b.key),
    );
};

// The pinned ones first, so each keeps its number (agent.select), then every
// agent with its helpers that Herdr lists as agents too.
const keyOrder = (pinned, drawn, all) => {
  const listed = new Set(all.map((row) => row.agent.address));
  const withHelpers = drawn.flatMap((row) => [
    row.agent.address,
    ...row.helpers
      .map((h) => h.terminal.address)
      .filter((address) => listed.has(address)),
  ]);
  return [
    ...new Set([...pinned.map((row) => row.agent.address), ...withHelpers]),
  ];
};

// The helpers with a pane and no row of their own that stopped with a question.
// Another finished one is no news: its agent takes it from there.
const askingHelpers = (all, away) =>
  all.filter(
    (row) => row.nested && !row.agent.pinned && row.asks && !isAway(row, away),
  );

// Everything the pane draws, from Herdr's agents(), panes() and terminals(),
// `on`, the terminal the person is on, and `offline`, the names of machines
// Herdr can't reach:
//   pinned: the pinned rows, first; groups: the rest, grouped;
//   order: every shown agent's address in drawn order, for agent.next, each
//   with its helpers that have a pane (keyOrder);
//   picks: what a search's arrow keys go through, in drawn order: the shown
//   agents and, under them, the helpers with a pane that match too;
//   (`viewedOf`: when the person looked at an agent that had finished, which
//   then stays in place as long as any idle one; `held`: the one just looked
//   at, which stays under Done until the person goes on; `aboutOf`: what else a
//   search looks through; `asksOf`: whether an agent's last words were a
//   question; `cutOf`: whether an error cut it off);
//   needing: every address that needs the person, in the order drawn without
//   filters; finished: the finished agents not looked at yet, and the helpers
//   among them that ask something (askingHelpers), those cut off first, then
//   those that ask, each the longest waiting first; freed: the idle ones whose usage
//   limit is over and not looked at since (`freeOf`: since when one can go on, or null), the longest
//   waiting first; away: the rows put away with their tab; counts / machines:
//   what the filter chips offer; hidden: rows filtered out.
export const arrange = ({
  aboutOf = () => '',
  agents = [],
  asksOf = () => false,
  away = new Set(),
  cutOf,
  freeOf = () => null,
  held = null,
  now = Date.now(),
  offline = [],
  on = agents.find((agent) => agent.focused)?.address ?? null,
  panes = [],
  query = '',
  sinceOf = (agent) => agent.since ?? null,
  terminals = [],
  view: given = DEFAULT_VIEW,
  viewedOf = () => null,
} = {}) => {
  const view = normalizeView(given);
  const isShown = (key) => !query.trim() && !view.hiddenMachines.includes(key);
  const context = {
    now,
    offline: offline.filter(isShown),
    places: placesOf(panes),
    view,
  };
  const all = toRows({
    aboutOf,
    agents,
    asksOf,
    cutOf,
    freeOf,
    held,
    on,
    sinceOf,
    terminals,
    view,
    viewedOf,
  });
  const own = all.filter((row) => !row.nested || row.agent.pinned);
  const rows = own.filter((row) => !isAway(row, away));
  // A search finds the ones put away too.
  const kept = keptRows(all, view, query).filter(
    (row) => query.trim() || !isAway(row, away),
  );
  const { groups, pinned } = sections(kept, context);
  // In the order everything has without filters, so going to one a filter
  // hides, which then shows, doesn't change what comes next. On copies: drawing
  // marks the rows. Once each: a pinned helper is also under its agent.
  const every = sections(
    own.map((row) => ({ ...row })),
    context,
  );
  const needing = new Set(
    [...every.pinned, ...flatRows(every.groups)].flatMap((row) => row.needing),
  );
  const drawn = [...pinned, ...flatRows(groups)];
  const matching = new Set(
    all
      .filter((row) => passes(row, view, query))
      .map((row) => row.agent.address),
  );
  const picks = drawn.flatMap((row) => [
    row.agent.address,
    ...row.helpers
      .map((h) => h.terminal.address)
      .filter((address) => matching.has(address)),
  ]);
  return {
    away: own
      .filter((row) => isAway(row, away))
      .toSorted(COMPARE.recent)
      .map((row) => withText(row, { group: 'none', inner: 'none' })),
    counts: countStatuses(rows),
    finished: [...rows, ...askingHelpers(all, away)]
      .filter((row) => row.agent.status === 'done')
      .toSorted(
        (x, y) =>
          Number(y.cut === true) - Number(x.cut === true) ||
          Number(y.asks) - Number(x.asks) ||
          -COMPARE.recent(x, y),
      )
      .map((row) => row.agent.address),
    freed: rows
      .filter((row) => row.freed && rowStatus(row) === 'idle')
      .toSorted((x, y) => freeOf(x.agent) - freeOf(y.agent))
      .map((row) => row.agent.address),
    groupIds: groupIdsOf(
      own.filter((row) => !row.agent.pinned),
      view,
      view.group === 'machine' ? offline : [],
    ),
    groups,
    hidden: rows.filter((row) => !kept.includes(row)).length,
    machines: machineList(
      rows.map((row) => row.agent),
      offline,
    ),
    needing: [...needing],
    order: keyOrder(pinned, drawn, all),
    picks: [...new Set(picks)],
    pinned,
    total: rows.length,
    view,
  };
};

// The folded sidebar's rows, in parts with a line between them: the pinned ones,
// then each machine's when they are grouped by machine, else all others.
export const railParts = ({ groups, pinned, view }) => {
  const parts = groups.map((group) => flatRows([group]));
  return [
    pinned,
    ...(view.group === 'machine' ? parts : [parts.flat()]),
  ].filter((rows) => rows.length > 0);
};

// An agent's helpers as its rows show them: all of them, or folded, the one
// the person is on.
export const shownHelpers = (row, { folded, on }) =>
  folded ? onlyHelper(row.helpers, on) : row.helpers;

// The status a row's mark shows: its own, or a more urgent one of a helper
// that isn't shown under it.
export const markStatus = (row, shown) => {
  const drawn = new Set(shown.map((h) => h.terminal.address));
  const hidden = row.tree.filter((h) => !drawn.has(h.terminal.address));
  const rank = Math.max(RANK[row.agent.status] ?? 0, helperRankOf(hidden));
  return rowStatus({ ...row, rank });
};

// Where "next" goes from `current`: to an agent that needs the person and
// that "next" hasn't been to yet (`seen`), then to such finished ones, the
// longest waiting first, and ones whose usage limit is over, then around those
// that still need them. A filter or a
// search leaves none out; helpers count, by their own address. Null when none.
export const nextToSee = (
  { finished = [], freed = [], needing },
  current = null,
  seen = new Set(),
) => {
  const at = needing.indexOf(current);
  const others = [
    ...needing.slice(at + 1),
    ...needing.slice(0, Math.max(at, 0)),
  ];
  const unseen = [...finished, ...freed].filter(
    (address) => !seen.has(address),
  );
  return (
    others.find((address) => !seen.has(address)) ??
    unseen.find((address) => address !== current) ??
    others[0] ??
    needing[0] ??
    null
  );
};

// Whether the person, on terminal `on`, is at an agent: on it or on one of its
// helpers.
export const isAtAgent = (terminals, address, on) =>
  address !== null &&
  (address === on ||
    helperTree(terminals, address).some((h) => h.terminal.address === on));

// The highlighted search result: the agent and its place among the results.
export const pickAt = (picks, at) => ({
  address: picks[at] ?? null,
  at: Math.max(0, at),
});

// Whom the highlight is on: the same agent while it matches, else the one now in
// its place.
export const pickOf = (picks, { address, at }) =>
  picks.includes(address)
    ? address
    : (picks[Math.min(at, picks.length - 1)] ?? null);

// How long ago, short: "<1m", "12m", "3h", "2d".
export const ago = (ms) => {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
};
