// Draws the real view with a stand-in for Herdr (screen/) and uses it as a
// person would.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { herdr, reset } from './screen/herdr.js';
import {
  clearStorage,
  click,
  find,
  later,
  open,
  rowsOf,
  textOf,
} from './screen/load.js';

const MINUTE = 60_000;
// One time for every agent, so none is newer than another by chance.
const START = Date.now();
const PINNED = 'g-pinned';
const IN_PLACE = /Flock is in place/u;
const NEEDING = /!/u;
const FOCUS = 'agent.focus';
const NEXT = 'flock.next';
const ASKING = /\?/u;
const CUT = /cut off/u;
const ONE_ASKING = /1 \?/u;
const ONE_NEEDING = /1 !/u;
const NO_AGENTS = /No agents yet/u;

const agent = (address, fields = {}) => ({
  address,
  app: 'claude-code',
  focused: false,
  pane: `p-${address}`,
  pane_name: null,
  pinned: false,
  program: { key: 'claude', name: 'Claude Code' },
  seq: 0,
  since: START - 1_000,
  space: 's1',
  space_name: 'proj',
  status: 'idle',
  tab: `t-${address}`,
  tab_index: 1,
  tab_name: '1',
  title: `Task ${address}`,
  ...fields,
});

// A helper running in a plain terminal, with no pane of its own.
const withLoneHelper = () => {
  herdr.spaces = [
    { id: 's1', name: 'proj', tabs: [{ id: 'tsh', index: 9, name: '9' }] },
  ];
  herdr.panes = [{ pane: 'p-sh', tab: 'tsh', terminal: 'sh' }];
  herdr.terminals = [
    { address: 'sh', state: 'live' },
    {
      address: 'job',
      name: 'job',
      parent: 'sh',
      state: 'live',
      status: 'done',
      status_ms: Date.now() - 120 * MINUTE,
    },
  ];
};

const foldEvery = (isOpen) => {
  herdr.shared['flock.fold'] = { at: Date.now() + 1, open: isOpen };
};
const foldsStored = () => JSON.parse(localStorage.getItem('folded') ?? '[]');
const typeFix = (view) => {
  view.search.input.text = 'fix';
  view.search.input.send('change', later);
};
// Lets what the mod started finish.
const settled = () => setImmediate();
const command = async (name) => {
  herdr.waiting.shift()(name);
  await settled();
};

const MAC = 'machine:mac';
const BOX = 'machine:box';
const openBoth = () => {
  herdr.agents = [agent('a'), agent('mac/b'), agent('box/c')];
  const panes = [open(), open()];
  for (const pane of panes) pane.render();
  return panes;
};
const openSearch = () => {
  herdr.agents = [
    agent('a', { title: 'Fix the login' }),
    agent('b', { title: 'Write the notes' }),
    agent('c', { title: 'Fix the notes' }),
  ];
  const view = open();
  click(view.render(), 'flock-search');
  return view;
};
const press = (view, keystroke) =>
  find(view.render(), 'flock-search-box').calls.get('on_key_down')(
    { keystroke },
    later,
  );
const openPopup = (props) => {
  herdr.props = { overlay: 'o1', ...props };
  return open();
};

beforeEach(() => {
  reset();
  clearStorage();
});

describe('the list', () => {
  test('says so when there are no agents', () => {
    assert.match(textOf(open().render()), NO_AGENTS);
  });

  test('a folded Pinned still says that an agent needs the person', () => {
    herdr.agents = [
      agent('a', { pinned: true, status: 'blocked' }),
      agent('b', { pinned: true }),
      agent('c'),
    ];
    const view = open();
    assert.doesNotMatch(textOf(find(view.render(), PINNED)), NEEDING);
    click(view.render(), PINNED);
    const drawn = view.render();
    assert.equal(find(drawn, 'a-a'), null);
    assert.match(textOf(find(drawn, PINNED)), ONE_NEEDING);
  });

  test('clicking a finished helper without a pane leaves it in place', () => {
    herdr.agents = [
      agent('x', { since: START - 10 * MINUTE }),
      agent('y', { since: START - 30 * MINUTE }),
    ];
    withLoneHelper();
    const view = open();
    const before = rowsOf(view);
    assert.ok(before.includes('a-job'));
    click(view.render(), 'a-job');
    assert.deepEqual(herdr.ran.at(-1), ['terminal.peek', { terminal: 'job' }]);
    herdr.focused = { pane: null, tab: 'tsh', terminal: 'job' };
    assert.deepEqual(rowsOf(view), before);
    assert.deepEqual(view.result.finished, []);
    // Nor is it collapsed as long idle once the person goes on.
    herdr.focused = { pane: 'p-x', tab: 't-x', terminal: 'x' };
    assert.deepEqual(rowsOf(view).toSorted(), before.toSorted());
  });

  test('a helper that finished behind another window is not seen yet', () => {
    withLoneHelper();
    herdr.active = false;
    herdr.focused = { pane: null, tab: 'tsh', terminal: 'job' };
    const view = open();
    view.render();
    assert.deepEqual(view.result.finished, ['job']);
    herdr.active = true;
    view.render();
    assert.deepEqual(view.result.finished, []);
  });

  test('the heading counts agents, not the rows a helper lifted', () => {
    herdr.agents = [
      agent('par'),
      agent('kid', { pinned: true, status: 'blocked' }),
    ];
    herdr.terminals = [
      { address: 'par', state: 'live', status: 'idle' },
      { address: 'kid', parent: 'par', state: 'live', status: 'blocked' },
    ];
    const heading = find(open().render(), 'flock-needing');
    assert.equal(textOf(heading), '1 needs you');
  });

  test('clicking an agent goes to it and moves no row', () => {
    herdr.agents = [agent('a', { status: 'done' }), agent('b'), agent('c')];
    const view = open();
    const before = rowsOf(view);
    click(view.render(), 'a-c');
    assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'c' }]]);
    herdr.focused = { pane: 'p-c', tab: 't-c', terminal: 'c' };
    herdr.agents[2].focused = true;
    assert.deepEqual(rowsOf(view), before);
  });

  test('a sidebar folded to its rail draws a row per agent', () => {
    herdr.agents = [agent('a'), agent('b')];
    const view = open();
    view.width = 60;
    assert.deepEqual(rowsOf(view), ['r-a', 'r-b']);
  });
});

// A line of a terminal's screen.
const textOfRow = (view, id) => textOf(find(view.render(), id));
const lineOf = (text) => ({
  cells: Array.from(text, (one) => ({ text: one === ' ' ? '' : one })),
  wrapped: false,
});
const goOnTo = (address, active) => {
  herdr.active = active;
  herdr.focused = {
    pane: `p-${address}`,
    tab: `t-${address}`,
    terminal: address,
  };
};

// The agents drawn, without the headers between them.
const agentsIn = (view) => rowsOf(view).filter((id) => id.startsWith('a-'));
describe('an agent whose usage limit is over', () => {
  const RULE = '─'.repeat(60);
  const screenOf = (at) => {
    const clock = new Date(at);
    const hour = clock.getHours();
    const time = `${hour % 12 || 12}:${String(clock.getMinutes()).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
    return [
      '❯ Fix the login',
      '',
      `  ⎿  You've hit your 5-hour limit · resets ${time} (Europe/Skopje)`,
      '',
      RULE,
      '❯ ',
      RULE,
    ].map((line) => lineOf(line));
  };
  const withLimit = (overAt) => {
    const since = START - 300 * MINUTE;
    herdr.agents = [agent('a', { since }), agent('b', { since }), agent('c')];
    herdr.screens = { a: screenOf(overAt) };
    const view = open();
    view.render();
    for (let i = 0; i < 3; i += 1) view.messages.tick(Date.now());
    return view;
  };
  test('comes back into view, and next goes to it once', async () => {
    const view = withLimit(START - 120 * MINUTE);
    assert.deepEqual(agentsIn(view), ['a-c', 'a-a']);
    await command(NEXT);
    assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'a' }]]);
    goOnTo('a', false);
    view.render();
    assert.deepEqual(view.result.freed, ['a']);
    goOnTo('a', true);
    view.render();
    // Not as one that just finished.
    assert.equal(view.held, null);
    assert.deepEqual(agentsIn(view), ['a-c', 'a-a']);
    view.render();
    assert.deepEqual(view.result.freed, []);
    goOnTo('c', true);
    assert.deepEqual(agentsIn(view), ['a-c', 'a-a']);
  });

  test('stays out of the way until then', () => {
    const view = withLimit(START + 120 * MINUTE);
    assert.deepEqual(agentsIn(view), ['a-c']);
    assert.deepEqual(view.result.freed, []);
  });
});

test('one cut off by an error says so, and next goes to it first', () => {
  const rule = '─'.repeat(60);
  const screenOf = (...lines) =>
    ['❯ Go on', '', ...lines, '', rule, '❯ ', rule].map((l) => lineOf(l));
  herdr.agents = ['long', 'asks', 'cut'].map((address, i) =>
    agent(address, { since: START - (30 - i) * MINUTE, status: 'done' }),
  );
  herdr.screens = {
    asks: screenOf('● It is ready. Shall I merge it?'),
    cut: screenOf(
      '● Shall I look at the tests first?',
      '',
      '∷ API Error: Connection lost mid-response. The response above may be incomplete.',
    ),
    long: screenOf('● It is live and well.'),
  };
  const view = open();
  const before = rowsOf(view);
  for (let i = 0; i < 3; i += 1) view.messages.tick(Date.now());
  view.render();
  assert.deepEqual(view.result.finished, ['cut', 'asks', 'long']);
  assert.deepEqual(rowsOf(view), before);
  assert.match(textOfRow(view, 'a-cut'), CUT);
  assert.doesNotMatch(textOfRow(view, 'a-cut'), ASKING);
  click(view.render(), 'flock-needing');
  assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'cut' }]]);
});

test("putting an agent away doesn't go to its helper", async () => {
  herdr.agents = [agent('a'), agent('h'), agent('z')];
  herdr.terminals = [
    { address: 'a', state: 'live' },
    { address: 'h', parent: 'a', state: 'live' },
  ];
  herdr.focused = { pane: 'p-a', tab: 't-a', terminal: 'a' };
  const view = open();
  view.render();
  assert.deepEqual(herdr.order, ['a', 'h', 'z']);
  await command('flock.away');
  assert.deepEqual(herdr.ran.at(-1), [FOCUS, { terminal: 'z' }]);
});

describe('two panes', () => {
  test('carry a command out once', async () => {
    const panes = openBoth();
    for (const name of ['flock.idle', 'flock.idle']) {
      const waiting = herdr.waiting.splice(0);
      assert.equal(waiting.length, panes.length);
      for (const answer of waiting) answer(name);
      await settled();
    }
    // Pressed twice: hidden, then shown again.
    assert.deepEqual(herdr.shared['flock.view'].hiddenStatuses, []);
    for (const answer of herdr.waiting.splice(0)) answer('flock.idle');
    await settled();
    assert.deepEqual(herdr.shared['flock.view'].hiddenStatuses, ['idle']);
  });

  test("keep each other's saved folds", () => {
    const [one, two] = openBoth();
    click(one.render(), `g-${MAC}`);
    click(two.render(), `g-${BOX}`);
    assert.deepEqual(foldsStored().toSorted(), [BOX, MAC]);
  });

  test('folding every group takes those a filter hides', () => {
    const [view] = openBoth();
    herdr.shared['flock.view'] = { hiddenStatuses: ['idle'] };
    foldEvery(false);
    view.render();
    const stored = foldsStored();
    assert.ok(stored.includes(MAC));
    assert.ok(stored.includes(BOX));
  });

  test('unfolding every group opens those the other one folded', () => {
    const [one, two] = openBoth();
    click(one.render(), `g-${MAC}`);
    foldEvery(true);
    two.render();
    assert.deepEqual(foldsStored(), []);
  });
});

describe('an agent that stopped with a question', () => {
  const RULE = '─'.repeat(60);
  const screenOf = (text) =>
    ['❯ Go on', '', `● ${text}`, '', RULE, '❯ ', RULE].map((l) => lineOf(l));
  const ASKS = screenOf('It is ready. Shall I merge it?');
  const withAgents = (since, status) => {
    herdr.agents = [
      agent('a', { since: since - 1_000, status }),
      agent('b', { since, status }),
      agent('c', { status: 'working' }),
    ];
    herdr.screens = { a: screenOf('It is merged.'), b: ASKS, c: ASKS };
    const view = open();
    view.render();
    for (let i = 0; i < 3; i += 1) view.messages.tick(Date.now());
    return view;
  };

  test('has a question mark, and next goes to it first', async () => {
    const view = withAgents(START - 2 * MINUTE, 'done');
    assert.match(textOfRow(view, 'a-b'), ASKING);
    assert.doesNotMatch(textOfRow(view, 'a-a'), ASKING);
    assert.doesNotMatch(textOfRow(view, 'a-c'), ASKING);
    await command(NEXT);
    assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'b' }]]);
    // Once it works again, the question is answered.
    herdr.agents[1].status = 'working';
    assert.doesNotMatch(textOfRow(view, 'a-b'), ASKING);
  });

  test('has it as a helper too', () => {
    const view = withAgents(START - 2 * MINUTE, 'done');
    herdr.terminals = [
      { address: 'b', name: 'helper', parent: 'a', state: 'live' },
    ];
    assert.match(textOfRow(view, 'h-b'), ASKING);
  });

  test('next goes to a helper that asks, not to one that only finished', () => {
    const view = withAgents(START - 2 * MINUTE, 'done');
    herdr.agents[0].status = 'working';
    herdr.agents.push(agent('d', { status: 'done' }));
    herdr.terminals = ['b', 'd'].map((address) => ({
      address,
      parent: 'a',
      state: 'live',
    }));
    view.render();
    assert.deepEqual(view.result.finished, ['b']);
    click(view.render(), 'flock-needing');
    assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'b' }]]);
  });

  test('is counted while it is out of the way', () => {
    const view = withAgents(START - 120 * MINUTE, 'idle');
    const tuck = rowsOf(view).find((id) => id.startsWith('tuck-'));
    assert.match(textOfRow(view, tuck), ONE_ASKING);
    click(view.render(), tuck);
    assert.doesNotMatch(textOfRow(view, tuck), ASKING);
    assert.match(textOfRow(view, 'a-b'), ASKING);
  });
});

describe('the search', () => {
  test('shows the matches, and Enter goes to the highlighted one', () => {
    const view = openSearch();
    assert.equal(view.search.input.focused, true);
    typeFix(view);
    const rows = rowsOf(view);
    assert.deepEqual(
      ['a-a', 'a-b', 'a-c'].filter((id) => rows.includes(id)),
      ['a-a', 'a-c'],
    );
    press(view, 'down');
    view.render();
    view.search.input.send('submit', later);
    assert.deepEqual(herdr.ran, [[FOCUS, { terminal: 'c' }]]);
    assert.equal(find(view.render(), 'flock-clear'), null);
    assert.ok(rowsOf(view).includes('a-b'));
  });

  test('keeps the highlight on its agent while matches come and go', () => {
    const view = openSearch();
    typeFix(view);
    press(view, 'down');
    herdr.agents = [
      ...herdr.agents.filter(({ address }) => address !== 'a'),
      agent('d', { title: 'Fix the docs' }),
    ];
    view.render();
    assert.equal(view.result.picks.length, 2);
    assert.equal(view.search.picked(), 'c');
  });

  test('finds an agent by a helper without a pane', () => {
    const view = openSearch();
    herdr.terminals = [
      { address: 'h', parent: 'b', state: 'live', template: 'reviewer' },
    ];
    view.search.input.text = 'reviewer';
    view.search.input.send('change', later);
    const rows = rowsOf(view);
    assert.ok(rows.includes('a-b'));
    assert.equal(rows.includes('a-a'), false);
  });

  test('scrolls to the highlight once, when it moves', () => {
    const view = openSearch();
    typeFix(view);
    press(view, 'down');
    view.render();
    assert.equal(view.scroll.at, rowsOf(view).indexOf('a-c'));
    view.scroll.at = null;
    view.render();
    assert.equal(view.scroll.at, null);
  });

  test('goes away on Escape', () => {
    const view = openSearch();
    typeFix(view);
    press(view, 'escape');
    assert.equal(find(view.render(), 'flock-clear'), null);
    assert.equal(view.search.input.text, '');
  });

  test('ends when the sidebar is folded, so the rail shows everyone', () => {
    const view = openSearch();
    typeFix(view);
    const everyone = ['a', 'b', 'c'];
    assert.equal(rowsOf(view).includes('a-b'), false);
    find(view.render(), 'flock').calls.get('on_size_change')(
      { width: 56 },
      later,
    );
    assert.equal(view.search.query, '');
    assert.equal(view.search.isOpen, false);
    const rail = rowsOf(view);
    assert.ok(
      everyone.every((address) =>
        rail.some((id) => id.endsWith(`-${address}`)),
      ),
    );
    assert.deepEqual(herdr.ran, []);
  });

  test('unfolds a folded sidebar, and folds it back', async () => {
    herdr.layout = {
      children: [
        {
          content: { mod: 'flock' },
          id: 'side',
          size: { px: 56 },
          type: 'block',
        },
        { content: 'terminal', id: 'main', type: 'block' },
      ],
      type: 'row',
    };
    const view = open();
    view.width = 56;
    await command('flock.search');
    assert.deepEqual(herdr.ran, [['layout.resize', { id: 'side', px: 268 }]]);
    assert.equal(view.search.input.focused, false);
    find(view.render(), 'flock').calls.get('on_size_change')(
      { width: 268 },
      later,
    );
    assert.equal(view.search.input.focused, true);
    view.search.close();
    assert.deepEqual(herdr.ran.at(-1), [
      'layout.resize',
      { id: 'side', px: 56 },
    ]);
  });
});

describe('the popups', () => {
  test('the setup dialog puts Flock in and takes it out again', async () => {
    const block = { content: { mod: 'agents' }, id: 'agents', type: 'block' };
    herdr.layout = { children: [block], type: 'column' };
    herdr.shared.layout = 'mine';
    const view = openPopup({});
    click(view.render(), 'flock-act');
    await settled();
    assert.equal(herdr.layout.children[0].content.mod, 'flock');
    assert.match(textOf(view.render()), IN_PLACE);
    click(view.render(), 'flock-act');
    await settled();
    assert.deepEqual(herdr.layout.children[0], block);
  });

  test('the view menu changes the shared view', () => {
    const view = openPopup({ menu: 'view' });
    click(view.render(), 'group-none');
    assert.equal(herdr.shared['flock.view'].group, 'none');
  });

  test("a row's menu pins its agent and closes", () => {
    const view = openPopup({
      address: 'a',
      menu: 'row',
      pane: 'p-a',
      pinned: false,
      tab: 't-a',
    });
    click(view.render(), 'pin');
    assert.deepEqual(herdr.ran, [
      ['terminal.pin', { pinned: true, terminal: 'a' }],
    ]);
    assert.deepEqual(herdr.closed, ['o1']);
  });
});
