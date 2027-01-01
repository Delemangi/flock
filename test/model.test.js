import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  agentName,
  ago,
  arrange,
  cleanTitle,
  flatRows,
  focusedRows,
  helperStatus,
  isAtAgent,
  loneHelpers,
  machineOf,
  markStatus,
  matchesQuery,
  nextToSee,
  normalizeView,
  pickAt,
  pickOf,
  railParts,
  shownHelpers,
  stampOf,
  storedView,
} from '../mods/flock/model.js';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

const counter = { seq: 0 };
const CLAUDE = 'Claude Code';
const agent = (address, fields = {}) => {
  counter.seq += 1;
  const slash = address.indexOf('/');
  const prefix = slash === -1 ? '' : address.slice(0, slash + 1);
  return {
    address,
    app: 'claude-code',
    focused: false,
    pane: `p-${address}`,
    pane_name: null,
    pinned: false,
    program: { icon: null, key: 'claude', name: CLAUDE, tint: false },
    seq: counter.seq,
    since: NOW - 60_000,
    space: `${prefix}sp1`,
    space_name: 'web',
    status: 'working',
    tab: 'tab1',
    tab_index: 1,
    tab_name: '1',
    title: '✦ Fix the login form',
    ...fields,
  };
};

const live = (address, parent, status) => ({
  address,
  name: address,
  parent,
  state: 'live',
  status,
  status_ms: NOW,
});

// What a row says, as it reads.
const textOf = (row) =>
  [row.first, row.second, row.detail].filter(Boolean).join(' · ');

const labels = (nodes) =>
  nodes.map((n) => [
    n.label,
    ...(n.children ? [labels(n.children)] : []),
    ...(n.rows?.length ? [n.rows.map((r) => r.agent.address)] : []),
  ]);

const paneOf = (address, cwd) => ({
  cwd,
  pane: `p-${address}`,
  tab: 'tab1',
});

describe('view', () => {
  test('unknown values fall back, and the second level never repeats the first', () => {
    assert.deepEqual(normalizeView(null), normalizeView({}));
    const v = normalizeView({
      group: 'space',
      hiddenStatuses: ['idle', 'nope', 'idle'],
      inner: 'space',
      sort: 'bogus',
    });
    assert.equal(v.group, 'space');
    assert.equal(v.inner, 'none');
    assert.equal(v.sort, 'urgency');
    assert.deepEqual(v.hiddenStatuses, ['idle']);
    assert.equal(
      normalizeView({ group: 'none', inner: 'space' }).inner,
      'none',
    );
  });
});

test('the second grouping is back once the first leaves it a place', () => {
  let stored = storedView({});
  const choose = (patch) => {
    stored = storedView({ ...stored, ...patch });
    return normalizeView(stored).inner;
  };
  assert.equal(choose({ group: 'space' }), 'none');
  assert.equal(choose({ group: 'machine' }), 'space');
  assert.equal(choose({ group: 'none' }), 'none');
  assert.equal(choose({ sort: 'name' }), 'none');
  assert.equal(choose({ group: 'machine' }), 'space');
  // Chosen off, it stays off.
  assert.equal(choose({ inner: 'none' }), 'none');
  choose({ group: 'space' });
  assert.equal(choose({ group: 'machine' }), 'none');
});

describe('rows', () => {
  test('machine comes from the address', () => {
    assert.equal(machineOf({ address: 'slav/t3' }), 'slav');
    assert.equal(machineOf({ address: 't3' }), '');
  });

  test('titles lose status glyphs, keep brackets and paths', () => {
    assert.equal(cleanTitle('✦  Working on it'), 'Working on it');
    assert.equal(cleanTitle('⠋ - Thinking'), 'Thinking');
    assert.equal(cleanTitle('[ ! ] Codex task'), 'Codex task');
    assert.equal(cleanTitle('OC | Fix the build'), 'Fix the build');
    assert.equal(cleanTitle('OCR | scans'), 'OCR | scans');
    assert.equal(cleanTitle('[web] login'), '[web] login');
    assert.equal(cleanTitle('~/code'), '~/code');
  });

  test('a row is named by its pane, a named tab, its title, else its program', () => {
    assert.equal(agentName(agent('t1', { pane_name: 'API' })), 'API');
    assert.equal(agentName(agent('t1', { tab_name: 'deploy' })), 'deploy');
    assert.equal(agentName(agent('t1')), 'Fix the login form');
    assert.equal(agentName(agent('t1', { title: '~/code/web' })), CLAUDE);
    assert.equal(agentName(agent('t1', { title: 'claude' })), CLAUDE);
    for (const title of ['Bump @types/node to 24', '@types/node: bump it']) {
      assert.equal(agentName(agent('t1', { title })), title);
    }
    for (const title of [
      'me@host: ~/code',
      'me@host:/srv',
      'me@a.com',
      String.raw`me@PC C:\src`,
    ]) {
      assert.equal(agentName(agent('t1', { title })), CLAUDE);
    }
  });

  test('a search matches every word anywhere in the row', () => {
    const a = agent('slav/t1');
    assert.ok(matchesQuery(a, 'login slav'));
    assert.ok(matchesQuery(a, 'WORKING'));
    assert.ok(!matchesQuery(a, 'login debian'));
    assert.ok(matchesQuery(a, '  '));
  });

  test("a helper's done is its parent's news; an error needs you", () => {
    const listed = new Map([['t9', 'done']]);
    assert.equal(
      helperStatus({ address: 't8', status: 'done' }, listed),
      'idle',
    );
    assert.equal(
      helperStatus({ address: 't8', status: 'error' }, listed),
      'blocked',
    );
    assert.equal(
      helperStatus({ address: 't9', status: 'idle' }, listed),
      'done',
    );
    assert.equal(
      helperStatus({ address: 't8', status: 'weird' }, listed),
      'idle',
    );
  });

  test('ago is short', () => {
    assert.equal(ago(10_000), '<1m');
    assert.equal(ago(12 * 60_000), '12m');
    assert.equal(ago(3 * HOUR), '3h');
    assert.equal(ago(50 * HOUR), '2d');
  });
});

describe('arrange', () => {
  test('groups by machine, this computer first, then by space', () => {
    const agents = [
      agent('slav/t1', { space: 'slav/a', space_name: 'api' }),
      agent('t1', { space: 'x', space_name: 'web', title: 'One' }),
      agent('t2', { space: 'x', space_name: 'web', title: 'Two' }),
      agent('t3', { space: 'y', space_name: 'docs' }),
      agent('debian/t1', { space: 'debian/a', space_name: 'ops' }),
    ];
    const result = arrange({ agents, now: NOW });
    assert.deepEqual(
      result.groups.map((g) => g.label),
      ['This computer', 'debian', 'slav'],
    );
    const local = result.groups[0];
    assert.deepEqual(
      local.children.map((c) => [c.label, c.solo]),
      [
        ['web', false],
        ['docs', true],
      ],
    );
    // A space of one names itself on its row.
    assert.equal(local.children[1].rows[0].first, 'docs');
    assert.equal(local.children[0].rows[0].second, null);
    assert.equal(result.total, 5);
    assert.deepEqual(
      result.machines.map((m) => [m.label, m.count]),
      [
        ['This computer', 3],
        ['debian', 1],
        ['slav', 1],
      ],
    );
  });

  test('long-idle agents go to one row at the end of their machine', () => {
    const agents = [
      agent('slav/t1', {
        since: NOW - 2 * HOUR,
        space: 'slav/a',
        status: 'idle',
      }),
      agent('slav/t2', {
        since: NOW - 3 * HOUR,
        space: 'slav/b',
        status: 'idle',
      }),
      agent('slav/t3', {
        since: NOW - 60_000,
        space: 'slav/c',
        status: 'idle',
      }),
    ];
    const [slav] = arrange({ agents, now: NOW }).groups;
    assert.deepEqual(
      slav.children.map((c) => c.key),
      ['slav/c'],
    );
    assert.deepEqual(
      slav.tucked.map((r) => r.agent.address),
      ['slav/t1', 'slav/t2'],
    );
    // Their space's header is gone, so the row says it.
    assert.equal(slav.tucked[0].first, 'web');
    const never = arrange({ agents, now: NOW, view: { tuck: 'off' } })
      .groups[0];
    assert.equal(never.tucked.length, 0);
    assert.equal(never.children.length, 3);
  });

  test('urgent agents are never tucked away; the focused one stays put', () => {
    const agents = [
      agent('t1', { focused: true, since: NOW - 5 * HOUR, status: 'idle' }),
      agent('t2', { since: NOW - 5 * HOUR, status: 'blocked' }),
    ];
    const [local] = arrange({
      agents,
      now: NOW,
      view: { inner: 'none' },
    }).groups;
    assert.deepEqual(
      local.tucked.map((r) => r.agent.address),
      ['t1'],
    );
    assert.deepEqual(
      local.rows.map((r) => r.agent.address),
      ['t2'],
    );
  });

  test('needs-you first, then the latest change', () => {
    const agents = [
      agent('t1', { since: NOW - 1_000, status: 'idle' }),
      agent('t2', { since: NOW - 5_000, status: 'working' }),
      agent('t3', { since: NOW - 9_000, status: 'blocked' }),
      agent('t4', { since: NOW - 100, status: 'working' }),
    ];
    const view = { group: 'none' };
    assert.deepEqual(arrange({ agents, now: NOW, view }).order, [
      't3',
      't4',
      't1',
      't2',
    ]);
    assert.deepEqual(
      arrange({ agents, now: NOW, view: { ...view, sort: 'opened' } }).order,
      ['t1', 't2', 't3', 't4'],
    );
  });

  test('group by status or program', () => {
    const agents = [
      agent('t1', { status: 'idle' }),
      agent('t2', {
        program: { key: 'codex', name: 'Codex' },
        status: 'blocked',
      }),
    ];
    assert.deepEqual(
      labels(
        arrange({ agents, now: NOW, view: { group: 'status', inner: 'none' } })
          .groups,
      ),
      [
        ['Needs you', ['t2']],
        ['Idle', ['t1']],
      ],
    );
    assert.deepEqual(
      labels(
        arrange({ agents, now: NOW, view: { group: 'program', inner: 'none' } })
          .groups,
      ),
      [
        [CLAUDE, ['t1']],
        ['Codex', ['t2']],
      ],
    );
  });
});

const helper = (address, parent) => ({ address, parent, state: 'live' });

describe('arrange: filters and helpers', () => {
  test('filters hide statuses and machines, never the focused or pinned agent', () => {
    const agents = [
      agent('t1', { status: 'idle' }),
      agent('t2', { focused: true, status: 'idle' }),
      agent('slav/t1'),
      agent('slav/t2', { pinned: true }),
    ];
    const result = arrange({
      agents,
      now: NOW,
      view: { hiddenMachines: ['slav'], hiddenStatuses: ['idle'] },
    });
    assert.deepEqual(
      result.pinned.map((r) => r.agent.address),
      ['slav/t2'],
    );
    assert.deepEqual(result.order, ['slav/t2', 't2']);
    assert.equal(result.hidden, 2);
    // The chips still count everything.
    assert.equal(result.counts.idle, 2);
    const searched = arrange({ agents, now: NOW, query: 'slav' });
    assert.deepEqual(searched.order, ['slav/t2', 'slav/t1']);
  });

  test('a helper that needs you lifts its parent and shows under it', () => {
    const agents = [
      agent('t1', { status: 'working' }),
      agent('t2', { status: 'idle' }),
    ];
    const terminals = [
      { address: 'h1', parent: 't2', state: 'live', status: 'error' },
      { address: 'h2', parent: 'h1', state: 'live', status: 'working' },
      { address: 'h3', parent: 't2', state: 'gone', status: 'working' },
    ];
    const result = arrange({
      agents,
      now: NOW,
      terminals,
      view: { group: 'none' },
    });
    assert.deepEqual(result.order, ['t2', 't1']);
    const [row] = result.groups[0].rows;
    assert.deepEqual(
      row.helpers.map((h) => [h.terminal.address, h.status, h.lines]),
      [
        ['h1', 'blocked', ['end']],
        ['h2', 'working', ['', 'end']],
      ],
    );
    assert.equal(result.counts.blocked, 1);
    assert.equal(nextToSee(result), 'h1');
    const hidden = arrange({
      agents,
      now: NOW,
      terminals,
      view: { group: 'none', helpers: false },
    });
    assert.deepEqual(hidden.groups[0].rows[0].helpers, []);
  });

  test('a kept helper with its own pane shows only under its parent', () => {
    const agents = [agent('t1'), agent('t5', { status: 'blocked' })];
    const terminals = [
      { address: 't5', parent: 't1', state: 'live', status: 'blocked' },
    ];
    const result = arrange({ agents, now: NOW, terminals });
    assert.equal(flatRows(result.groups).length, 1);
    assert.equal(result.machines[0].count, 1);
    assert.equal(result.groups[0].children[0].rows[0].rank, 4);
  });

  test('the keys go through helpers with a pane, after the pinned agents', () => {
    const agents = [
      agent('t1', { pinned: true }),
      agent('t2', { pinned: true }),
      agent('h1'),
      agent('h2'),
      agent('slav/t3'),
    ];
    // The last one has no pane, so Herdr can't go to it.
    const terminals = [
      helper('h1', 't1'),
      helper('h2', 'slav/t3'),
      helper('h3', 't2'),
    ];
    const { order } = arrange({ agents, now: NOW, terminals });
    assert.deepEqual(order, ['t1', 't2', 'h1', 'slav/t3', 'h2']);
  });

  test('two rows that read the same are told apart by their tab', () => {
    const agents = [
      agent('t1', { tab_index: 1, title: 'claude' }),
      agent('t2', { tab_index: 2, title: 'claude' }),
    ];
    const rows = arrange({ agents, now: NOW, view: { inner: 'none' } })
      .groups[0].rows;
    assert.deepEqual(rows.map(textOf).toSorted(), [
      'web · Claude Code · tab 1',
      'web · Claude Code · tab 2',
    ]);
  });

  test('the next agent that needs you wraps around', () => {
    const agents = [
      agent('t1', { status: 'blocked' }),
      agent('t2'),
      agent('t3', { status: 'blocked' }),
    ];
    const result = arrange({
      agents,
      now: NOW,
      view: { group: 'none', sort: 'opened' },
    });
    assert.equal(nextToSee(result, null), 't1');
    assert.equal(nextToSee(result, 't1'), 't3');
    assert.equal(nextToSee(result, 't3'), 't1');
    assert.equal(nextToSee(arrange({ agents: [agent('t9')] })), null);
  });

  test('agents whose core gives no time use the time Flock saw them change', () => {
    const agents = [agent('t1', { since: null, status: 'idle' })];
    const result = arrange({
      agents,
      now: NOW,
      sinceOf: () => NOW - 2 * HOUR,
      view: { inner: 'none' },
    });
    assert.equal(result.groups[0].tucked.length, 1);
    const unknown = arrange({ agents, now: NOW, view: { inner: 'none' } });
    assert.equal(unknown.groups[0].tucked.length, 0);
  });
});

describe('arrange: finding an agent', () => {
  test('one that a filter, a search or hidden helpers leave out is reached too', () => {
    const agents = [
      agent('t1', { status: 'blocked' }),
      agent('vps/t2', { status: 'blocked' }),
      agent('t3'),
    ];
    const terminals = [
      { address: 'h1', parent: 't3', state: 'live', status: 'blocked' },
    ];
    const needing = (options) =>
      arrange({ agents, now: NOW, terminals, ...options });
    const machine = needing({ view: { hiddenMachines: ['vps'] } });
    assert.equal(machine.counts.blocked, 3);
    assert.deepEqual(machine.needing.toSorted(), ['h1', 't1', 'vps/t2']);
    const status = needing({ view: { hiddenStatuses: ['blocked'] } });
    assert.equal(status.needing.length, 3);
    assert.equal(needing({ query: 'nothing' }).needing.length, 3);
    const quiet = needing({ view: { helpers: false } });
    assert.equal(quiet.needing.includes('h1'), true);
  });

  test('going through hidden ones reaches each, whichever shows meanwhile', () => {
    const visited = [];
    let current = null;
    for (let i = 0; i < 3; i += 1) {
      const on = current;
      const agents = ['t1', 't2', 't3'].map((address) =>
        agent(address, { focused: address === on, seq: 1, status: 'blocked' }),
      );
      const view = { hiddenStatuses: ['blocked'] };
      current = nextToSee(arrange({ agents, now: NOW, view }), on);
      visited.push(current);
    }
    assert.deepEqual(visited.toSorted(), ['t1', 't2', 't3']);
  });

  test('a search finds a helper with a pane, once', () => {
    const agents = [
      agent('t1', { title: 'fix login' }),
      agent('h1', { title: 'run tests' }),
    ];
    const terminals = [{ address: 'h1', parent: 't1', state: 'live' }];
    const find = (query, helpers) =>
      arrange({ agents, now: NOW, query, terminals, view: { helpers } });
    assert.deepEqual(find('tests', false).order, ['h1']);
    assert.deepEqual(find('tests', true).order, ['h1']);
    assert.equal(find('tests', true).total, 1);
    assert.equal(find('tests', true).hidden, 1);
    // Under its agent already, where the arrow keys reach it.
    assert.deepEqual(find('claude', true).order, ['t1', 'h1']);
    assert.deepEqual(find('claude', true).picks, ['t1', 'h1']);
    assert.deepEqual(find('login', true).picks, ['t1']);
    assert.deepEqual(find('', false).order, ['t1']);
  });

  test('an agent whose hidden helper needs you says so', () => {
    const agents = [agent('t1'), agent('t2')];
    const terminals = [
      { address: 'h1', parent: 't1', state: 'live', status: 'blocked' },
    ];
    const markOf = (options, folded = false) => {
      const { groups } = arrange({
        agents,
        now: NOW,
        terminals,
        view: { group: 'status', inner: 'none', ...options },
      });
      const [first] = groups;
      assert.equal(first.label, 'Needs you');
      assert.equal(first.rows.length, 1);
      const [row] = first.rows;
      return markStatus(row, shownHelpers(row, { folded, on: null }));
    };
    assert.equal(markOf({ helpers: false }), 'blocked');
    assert.equal(markOf({}, true), 'blocked');
    // The helper's own row shows it.
    assert.equal(markOf({}), 'working');
    // Working helpers too, but a finished one is no news.
    for (const [status, mark] of [
      ['working', 'working'],
      ['done', 'idle'],
    ]) {
      const { groups } = arrange({
        agents: [agent('t1', { status: 'idle' })],
        now: NOW,
        terminals: [{ ...terminals[0], status }],
        view: { helpers: false, inner: 'none' },
      });
      assert.equal(markStatus(groups[0].rows[0], []), mark);
    }
  });

  test("a helper you're on keeps itself and its agent in sight", () => {
    const agents = [agent('t1'), agent('t2')];
    const terminals = ['h1', 'h2'].map((address) => ({
      address,
      parent: 't1',
      state: 'live',
      status: 'working',
    }));
    const view = { helpers: false, hiddenStatuses: ['working'] };
    const at = (on) => arrange({ agents, now: NOW, on, terminals, view });
    assert.deepEqual(at(null).order, []);
    const { groups, order, view: used } = at('h2');
    assert.deepEqual(order, ['t1']);
    const [row] = focusedRows(groups[0], used);
    assert.deepEqual(
      row.helpers.map((h) => h.terminal.address),
      ['h2'],
    );
    const all = arrange({ agents, now: NOW, on: 'h2', terminals });
    const [shown] = focusedRows(all.groups[0], all.view);
    assert.equal(shown.helpers.length, 2);
    const kept = shownHelpers(shown, { folded: true, on: 'h2' });
    assert.equal(kept.length, 1);
    assert.deepEqual(kept[0].lines, ['end']);
  });

  test('a pinned helper is one stop, so the ones after it are reached', () => {
    const agents = [
      agent('h1', { pinned: true, status: 'blocked' }),
      agent('t1', { status: 'blocked' }),
      agent('t2', { status: 'blocked' }),
    ];
    const terminals = [{ address: 'h1', parent: 't1', state: 'live' }];
    const { needing } = arrange({
      agents,
      now: NOW,
      terminals,
      view: { sort: 'opened' },
    });
    assert.deepEqual(needing, ['h1', 't1', 't2']);
  });

  test('a search finds agents the filters hide', () => {
    const agents = [
      agent('t1', { title: 'fix login' }),
      agent('vps/t2', { status: 'idle', title: 'fix api' }),
    ];
    const view = { hiddenMachines: ['vps'], hiddenStatuses: ['idle'] };
    const found = (query) => arrange({ agents, now: NOW, query, view }).order;
    assert.deepEqual(found('api'), ['vps/t2']);
    assert.deepEqual(found('  '), ['t1']);
  });

  test('two alike in one tab are told apart by folder, else by pane', () => {
    const agents = [agent('t1'), agent('t2'), agent('vps/t3')];
    const details = (panes) => {
      const { groups, pinned } = arrange({
        agents,
        now: NOW,
        panes,
        view: { inner: 'none', sort: 'opened' },
      });
      return [...pinned, ...groups.flatMap((g) => g.rows)].map((r) => r.detail);
    };
    assert.deepEqual(
      details([
        paneOf('t1', '/home/me/api/'),
        paneOf('t2', String.raw`C:\work\site`),
      ]),
      ['api', 'site', null],
    );
    // A pane without an agent counts too.
    assert.deepEqual(
      details([
        paneOf('t1', '/home/me/api'),
        paneOf('shell', '/home/me/api'),
        paneOf('t2', '/home/me/api'),
      ]),
      ['pane 1', 'pane 3', null],
    );
    assert.deepEqual(details([]), ['pane 1', 'pane 2', null]);
    for (const one of agents) one.pinned = true;
    assert.deepEqual(details([]), ['pane 1', 'pane 2', null]);
  });

  test("a folded group still has the agent you're on", () => {
    const agents = [
      agent('t1'),
      agent('t2', { focused: true }),
      agent('t3', { space: 'sp2', space_name: 'api' }),
    ];
    const { groups, view } = arrange({ agents, now: NOW });
    const [machine] = groups;
    const shown = (node) =>
      focusedRows(node, view).map((r) => [r.agent.address, textOf(r)]);
    // Folding the machine hides the space's header, so the row names it.
    assert.deepEqual(shown(machine), [
      ['t2', 'web · Fix the login form · pane 2'],
    ]);
    assert.deepEqual(shown(machine.children[0]), [
      ['t2', 'Fix the login form · pane 2'],
    ]);
    assert.deepEqual(shown(machine.children[1]), []);
  });
});

describe('arrange: nothing out of sight', () => {
  test('a machine out of reach stays, unless hidden or searched past', () => {
    const agents = [agent('t1'), agent('vps/t2')];
    const seen = (options) => {
      const { groups, machines } = arrange({
        agents,
        now: NOW,
        offline: ['box', 'vps'],
        ...options,
      });
      return [groups.map((g) => [g.label, g.total]), machines.length];
    };
    const local = ['This computer', 1];
    assert.deepEqual(seen({}), [[local, ['box', 0], ['vps', 1]], 3]);
    const hidden = { view: { hiddenMachines: ['box'] } };
    assert.deepEqual(seen(hidden), [[local, ['vps', 1]], 3]);
    assert.deepEqual(seen({ query: 'web' }), [[local, ['vps', 1]], 3]);
    assert.deepEqual(seen({ view: { group: 'space' } })[0].length, 2);
  });

  test('a helper started from a plain terminal gets a row of its own', () => {
    const agents = [agent('t1')];
    const terminals = [
      live('t1', null, 'working'),
      live('t2', null, null),
      live('under', 't1', 'blocked'),
      live('lone', 't2', 'blocked'),
      live('child', 'lone', 'working'),
      live('script', 't2', null),
      live('deep', 'script', 'error'),
      live('elsewhere', 'gone', 'blocked'),
      // Its starter ended, so the agent's row can't reach it.
      { ...live('ended', 't1', 'idle'), state: 'finished' },
      live('cut-off', 'ended', 'done'),
    ];
    const panes = [
      { pane: 'p1', tab: 'tab2', terminal: 't1' },
      { pane: 'p2', tab: 'tab2', terminal: 't2' },
    ];
    const spaces = [
      { id: 'sp2', name: 'tools', tabs: [{ id: 'tab2', index: 1, name: '1' }] },
    ];
    const lone = loneHelpers({ agents, panes, spaces, terminals });
    assert.deepEqual(
      lone.map((a) => [a.address, a.status, a.space_name, a.pane]),
      [
        ['lone', 'blocked', 'tools', null],
        ['deep', 'blocked', 'tools', null],
        ['cut-off', 'done', 'tools', null],
      ],
    );
    const result = arrange({ agents: [...agents, ...lone], terminals });
    assert.deepEqual(result.needing.toSorted(), ['deep', 'lone', 'under']);
    assert.equal(result.total, 4);
  });
});

test("a row doesn't repeat its name as its space", () => {
  const { groups } = arrange({
    agents: [
      agent('t1', { space: 's1', space_name: 'plexo', tab_name: 'Plexo' }),
      agent('t2', { space: 's2', space_name: 'web', tab_name: 'Plexo' }),
    ],
    now: NOW,
    view: { group: 'status', inner: 'none' },
  });
  assert.deepEqual(
    groups[0].rows.map((r) => [r.agent.address, textOf(r)]).toSorted(),
    [
      ['t1', 'Plexo'],
      // A name someone gave it comes first.
      ['t2', 'Plexo · web'],
    ],
  );
});

test('the folded sidebar parts pinned agents and machines', () => {
  const agents = [
    agent('t1', { pinned: true }),
    agent('t2'),
    agent('t3', { since: NOW - 5 * HOUR, status: 'idle' }),
    agent('slav/t1'),
  ];
  const parts = (view) =>
    railParts(arrange({ agents, now: NOW, offline: ['mac'], view })).map(
      (rows) => rows.map((r) => r.agent.address),
    );
  assert.deepEqual(parts({}), [['t1'], ['t2', 't3'], ['slav/t1']]);
  assert.equal(parts({ group: 'program' }).length, 2);
});

// The agents a machine shows outside its idle row.
const inView = (result) =>
  result.groups
    .flatMap((group) => group.children.flatMap((child) => child.rows))
    .map((row) => row.agent.address)
    .toSorted();

describe('next, pinned and put away', () => {
  test('next: those that need you, then the finished ones, then around', () => {
    const agents = [
      agent('t1', { status: 'blocked' }),
      agent('t2', { since: NOW - HOUR, status: 'done' }),
      agent('t3', { status: 'blocked' }),
      agent('t4', { since: NOW - 2 * HOUR, status: 'done' }),
    ];
    const visited = new Set();
    const went = [];
    let on = null;
    for (let i = 0; i < 6; i += 1) {
      on = nextToSee(arrange({ agents, now: NOW }), on, visited);
      visited.add(on);
      went.push(on);
      // Looking at a finished one turns it idle.
      const at = Number(on.slice(1)) - 1;
      if (agents[at].status === 'done') agents[at].status = 'idle';
    }
    assert.equal(went.slice(0, 2).toSorted().join(' '), 't1 t3');
    assert.deepEqual(went.slice(2, 4), ['t4', 't2']);
    assert.equal(went.slice(4).toSorted().join(' '), 't1 t3');
  });

  test('one whose usage limit is over stays in view until looked at', () => {
    const agents = ['t1', 't2', 't3', 't4'].map((id) =>
      agent(id, { since: NOW - 30 * HOUR, status: 'idle' }),
    );
    agents.push(agent('t5', { status: 'done' }));
    const free = { t2: NOW - 3 * HOUR, t3: NOW - 9 * HOUR, t4: NOW - HOUR };
    const viewed = { t4: NOW - 2 * HOUR };
    const at = (now) =>
      arrange({
        agents,
        freeOf: (a) => free[a.address] ?? null,
        now,
        viewedOf: (a) => viewed[a.address] ?? null,
      });
    // The longest waiting first, after the finished ones.
    assert.deepEqual(at(NOW).freed, ['t3', 't2', 't4']);
    assert.deepEqual(inView(at(NOW)), ['t2', 't3', 't4', 't5']);
    assert.equal(nextToSee(at(NOW)), 't5');
    assert.equal(nextToSee(at(NOW), 't5', new Set(['t5'])), 't3');
    // Once looked at, as any idle one.
    viewed.t3 = NOW;
    assert.deepEqual(at(NOW).freed, ['t2', 't4']);
    assert.deepEqual(inView(at(NOW)), ['t2', 't3', 't4', 't5']);
    assert.deepEqual(inView(at(NOW + 2 * HOUR)), ['t2', 't4', 't5']);
  });

  test('pinned agents keep their places, whatever their status', () => {
    const agents = [
      agent('t1', { pinned: true, status: 'idle' }),
      agent('t2', { pinned: true, status: 'blocked' }),
    ];
    const { order } = arrange({ agents, now: NOW });
    assert.deepEqual(order, ['t1', 't2']);
  });

  test('one put away leaves the list until it is looked at or searched', () => {
    const away = new Set(['tab2']);
    const agents = [
      agent('t1'),
      agent('t2', { pinned: true, tab: 'tab2', tab_index: 2 }),
    ];
    const given = { agents, away, now: NOW };
    const result = arrange(given);
    assert.deepEqual(result.order, ['t1']);
    assert.deepEqual(
      result.away.map((r) => r.agent.address),
      ['t2'],
    );
    assert.equal(result.hidden, 0);
    assert.equal(result.total, 1);
    assert.equal(arrange({ ...given, query: 'login' }).order.length, 2);
    assert.equal(arrange({ ...given, on: 't2' }).away.length, 0);
    agents[1].status = 'blocked';
    assert.deepEqual(arrange(given).needing, ['t2']);
    assert.equal(arrange(given).away.length, 0);
  });
});

const agentsWith = (status) => [
  agent('t1', { since: NOW - 60_000, status: 'working' }),
  agent('t2', { since: NOW - 5 * HOUR, status, tab_index: 2 }),
  agent('t3', { since: NOW - 2 * 60_000, status: 'done', tab_index: 3 }),
  agent('t4', { space: 'sp2', space_name: 'api', status: 'blocked' }),
];

const orderOf = (status, viewed = null) =>
  arrange({
    agents: agentsWith(status),
    now: NOW,
    viewedOf: (a) => (a.address === 't2' ? viewed : null),
  }).groups[0].children.map((node) => node.rows.map((r) => r.agent.address));

describe('looking at a finished agent leaves every row in place', () => {
  test('whatever its age', () => {
    assert.deepEqual(orderOf('done'), [['t1', 't3', 't2'], ['t4']]);
    assert.deepEqual(orderOf('idle', NOW), orderOf('done'));
  });

  test('until it is idle for long', () => {
    assert.deepEqual(orderOf('idle', NOW - 2 * HOUR), [['t1', 't3'], ['t4']]);
  });
});

const byStatus = (status, held) =>
  arrange({
    agents: agentsWith(status),
    held,
    now: NOW,
    view: { group: 'status', inner: 'none', tuck: 'off' },
  }).groups.map((node) => [node.key, ...node.rows.map((r) => r.agent.address)]);

test('grouped by status, a finished agent just looked at stays under Done', () => {
  assert.deepEqual(byStatus('idle', 't2'), byStatus('done', null));
  assert.deepEqual(byStatus('idle', null).at(-1), ['idle', 't2']);
  // Working again, it goes where it belongs.
  assert.deepEqual(byStatus('working', 't2'), byStatus('working', null));
});

const foundBy = (query) =>
  arrange({
    aboutOf: (a) => (a.address === 't1' ? 'fix/login Deploy it tonight?' : ''),
    agents: agentsWith('idle'),
    now: NOW,
    query,
  }).order;

test('the highlighted result stays on its agent as results come and go', () => {
  const first = pickOf(['t1', 't2'], { address: null, at: 0 });
  assert.equal(first, 't1');
  const second = pickAt(['t1', 't2', 't3'], 1);
  assert.equal(pickOf(['t2', 't3'], second), 't2');
  assert.equal(pickOf(['t0', 't1', 't2'], second), 't2');
  // Gone: the one in its place, or the last.
  assert.equal(pickOf(['t1', 't3'], second), 't3');
  assert.equal(pickOf(['t1'], second), 't1');
  assert.equal(pickOf([], second), null);
  assert.equal(pickOf(['t1'], pickAt([], -1)), 't1');
});

test('being on a helper is being at its agent', () => {
  const terminals = [
    { address: 't1', parent: null, state: 'live' },
    { address: 'h1', parent: 't1', state: 'live' },
  ];
  assert.equal(isAtAgent(terminals, 't1', 't1'), true);
  assert.equal(isAtAgent(terminals, 't1', 'h1'), true);
  assert.equal(isAtAgent(terminals, 't1', 't2'), false);
  assert.equal(isAtAgent(terminals, null, null), false);
});

test('a search finds an agent by its branch and what it last said', () => {
  assert.deepEqual(foundBy('deploy'), ['t1']);
  assert.deepEqual(foundBy('FIX/login tonight'), ['t1']);
  assert.deepEqual(foundBy('nothing like it'), []);
});

test('what Flock remembers of an agent', () => {
  const working = stampOf(undefined, 'working', 1);
  assert.equal(stampOf(working, 'working', 2), working);
  const done = stampOf(working, 'done', 3);
  assert.deepEqual(done, { at: 3, done: true, s: 'idle' });
  const seen = stampOf(done, 'idle', 4);
  assert.deepEqual(seen, { at: 3, done: false, s: 'idle', viewed: 4 });
  assert.equal(stampOf(seen, 'idle', 5), seen);
  // An entry from an older Flock.
  const old = { at: 1, s: 'idle' };
  assert.equal(stampOf(old, 'idle', 5), old);
});
