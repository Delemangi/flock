// Flock: the Agents pane, grouped by machine and then space (or by program
// or status), with filters, search, tucked-away idle agents and a menu per
// row. The same mod draws its popups (`props.menu`) and its setup dialog
// (opened from the palette).
import { h_flex as hFlex, ScrollHandle, v_flex as vFlex } from 'gpui-base';
import { div, View } from 'gpui-kit';
import {
  agents,
  window as appWindow,
  checking,
  focused,
  machines as machineStates,
  nextCommand,
  panes,
  props,
  run,
  setAgentOrder,
  shared,
  spaces,
  terminalRows,
  terminals,
  theme,
} from 'herdr';

import { agentRow } from './agent-row.js';
import { withAlpha } from './color.js';
import { chips, toggleStatus } from './filters.js';
import { CUT_OFF, freeAt, limitNote } from './limit.js';
import {
  FOLD_KEY,
  forgetViewMenu,
  groupMenu,
  openMenu,
  openViewMenu,
  putAway,
  rowMenu,
  seeWindow,
  setView,
  view,
  viewMenu,
  zoomOf,
} from './menus.js';
import { createMessages } from './messages.js';
import {
  arrange,
  countStatuses,
  flatRows,
  focusedRows,
  helperTree,
  isAtAgent,
  isFreed,
  loneHelpers,
  machineOf,
  nextToSee,
  shownHelpers,
  stampOf,
} from './model.js';
import { goTo, helperRow, railRows } from './rows.js';
import { Search } from './search.js';
import { setupDialog } from './setup.js';
import { askCount, countMarks, icon, iconButton } from './widgets.js';

// Narrower than this (a sidebar folded to its rail) only icons and marks fit.
const NARROW_PX = 150;
// Commands come as "flock.<command>".
// The command carried out last, when and by which pane: they share this module.
const lastCommand = { at: 0, by: null, name: null };
const SAME_COMMAND_MS = 300;
const COMMAND_PREFIX = /^flock[.:]/u;
// Times on the rows say minutes at most, so a redraw a minute is enough.
const REDRAW_MS = 60_000;
// How often Flock looks whether an agent's screen is due to be read.
const READ_MS = 400;
// When a state change is forgotten once its agent is gone.
const FORGET_MS = 30 * 86_400_000;

// How long a row to scroll to may take to be drawn: going to an agent in a
// folded group draws it once Herdr has moved there.
const REVEAL_MS = 2_000;
// The headers that can be over the first agent: its group's and its space's.
const TOP_ITEMS = 2;

// The id of the row over the agents put away.
const AWAY = 'away';

const loadJson = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
};

const loadSet = (key) => {
  const list = loadJson(key, []);
  return new Set(Array.isArray(list) ? list : []);
};

// Saves which of `ids` are in `set`. Two Flock panes keep their lists under one
// key, so the rest stays as the other one left it.
const saveIn = (key, set, ids) => {
  const saved = loadSet(key);
  for (const id of ids) {
    if (set.has(id)) saved.add(id);
    else saved.delete(id);
  }
  if (saved.size === 0) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify([...saved]));
};

const countBy = (list, keyOf) => {
  const counts = new Map();
  for (const item of list) {
    counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  }
  return counts;
};

const toggle = (set, value) => {
  if (set.has(value)) set.delete(value);
  else set.add(value);
};

// Branches everyone is on, which say nothing about the work.
const PLAIN_BRANCHES = new Set(['main', 'master']);

// Each one that needs the person once: a pinned helper may be under a pinned
// agent too.
const pinnedCounts = (rows) => ({
  ...countStatuses(rows),
  blocked: new Set(rows.flatMap((row) => row.needing)).size,
});

const needText = (count) => `${count} need${count === 1 ? 's' : ''} you`;

const tuckText = (count, tuck) =>
  `${count} ${count === 1 ? 'agent' : 'agents'} idle for over ${tuck === '1d' ? 'a day' : 'an hour'}`;

// A machine group's icon: a monitor for this computer, a server for others.
const machineIconOf = (node) => {
  if (node.kind !== 'machine') return null;
  return node.key ? 'server' : 'monitor';
};

export default class Flock extends View {
  // An agent's row, then its helpers; folded, only the one you're on.
  agentRows(ctx, row, depth) {
    return [
      agentRow(this, ctx, row, depth),
      ...this.helpersOf(row).map((h) => helperRow(ctx, h, depth)),
    ];
  }

  // A "fold every group" from the view menu, once per request.
  applyFoldRequest(result) {
    const request = shared(FOLD_KEY);
    if (
      !request ||
      typeof request.at !== 'number' ||
      request.at <= this.foldAt
    ) {
      return;
    }
    this.foldAt = request.at;
    // Both also take the groups not drawn now (all idle, or filtered out), and
    // unfolding those another pane folded; helpers ("h:") have folds of their own.
    const ids = request.open
      ? [...this.folded, ...loadSet('folded')].filter(
          (id) => !id.startsWith('h:'),
        )
      : ['pinned', ...result.groupIds];
    for (const id of ids) {
      if (request.open) this.folded.delete(id);
      else this.folded.add(id);
    }
    saveIn('folded', this.folded, ids);
  }

  // Whether an agent stopped with a question; one out of usage can't take the
  // answer, and one cut off hadn't finished asking.
  asks({ address, status }) {
    return (
      ['done', 'idle'].includes(status) &&
      this.messages.of(address)?.isQuestion === true &&
      !this.messages.limitOf(address) &&
      !this.messages.isCut(address)
    );
  }

  // The agents put away with their tab, last, under one row.
  awayRows(ctx, rows) {
    const open = this.opened.has(AWAY);
    return [
      this.moreRow(ctx, {
        depth: 0,
        id: AWAY,
        open,
        rows,
        text: `${rows.length} put away`,
      }),
      ...(open ? rows.flatMap((row) => this.agentRows(ctx, row, 0)) : []),
    ];
  }

  // The branch an agent's folder is on, when it says something.
  branchOf(agent) {
    const branch = this.branches.get(agent.pane);
    return branch && !PLAIN_BRANCHES.has(branch) ? branch : null;
  }

  // The view menu going (picked, clicked away or Escape) lets the next
  // "Group and order agents" open it again.
  close() {
    if (this.menu === 'view') forgetViewMenu(this.overlay);
  }

  command(name) {
    switch (name) {
      case 'away': {
        const tab = focused()?.tab;
        // Only a tab with an agent: a plain terminal wouldn't come back.
        if (agents().some((a) => a.tab === tab)) this.putAway(tab);
        break;
      }
      case 'idle':
        toggleStatus('idle');
        break;
      case 'next':
        this.jumpToNext();
        break;
      case 'pin': {
        const at = focused()?.terminal;
        const agent = agents().find((a) => a.address === at);
        if (agent) {
          run('terminal.pin', { pinned: !agent.pinned, terminal: at });
        }
        break;
      }
      case 'search':
        // A second "Filter agents" with nothing typed puts the box away.
        if (this.search.isOpen && !this.search.query) this.search.close();
        else this.search.open();
        break;
      case 'view':
        openViewMenu();
        break;
      // No default
    }
  }

  // Since when an agent that a usage limit stopped can go on, or null while it
  // can't or when none did.
  freeOf(agent, now) {
    const limit = this.stoppedBy(agent);
    if (!limit) return null;
    const free = freeAt(limit, this.sinceOf(agent) ?? now);
    return free !== null && free <= now ? free : null;
  }

  group(ctx, node) {
    const bare = node.kind === 'none' || node.solo === true;
    const out = bare ? [] : [this.header(ctx, node)];
    const depth = node.depth + (bare ? 0 : 1);
    if (!bare && this.isFolded(node.id)) {
      // Folded, the agent you're on still shows, so you can see where you are.
      const rows = focusedRows(node, this.result.view);
      return [...out, ...rows.flatMap((r) => this.agentRows(ctx, r, depth))];
    }
    if (node.children) {
      for (const child of node.children) out.push(...this.group(ctx, child));
    } else {
      out.push(...node.rows.flatMap((row) => this.agentRows(ctx, row, depth)));
    }
    if (node.tucked.length > 0) {
      // A search shows every match, tucked away or not, without the toggle.
      const open = Boolean(this.search.query) || this.opened.has(node.id);
      if (!this.search.query) {
        const text = tuckText(node.tucked.length, ctx.view.tuck);
        out.push(
          this.moreRow(ctx, {
            depth,
            id: node.id,
            open,
            rows: node.tucked,
            text,
          }),
        );
      }
      // Collapsed, the agent you're on still shows, under the row, so going
      // to one doesn't move it.
      const rows = open ? node.tucked : node.tucked.filter((row) => row.here);
      out.push(...rows.flatMap((row) => this.agentRows(ctx, row, depth)));
    }
    return out;
  }

  header(ctx, node) {
    const { t } = ctx;
    const open = !this.isFolded(node.id);
    const sub = node.depth > 0;
    const machineIcon = machineIconOf(node);
    const offline =
      node.kind === 'machine' &&
      machineStates().some(
        (m) => (m.name ?? '') === node.key && m.layout === 'unavailable',
      );
    return hFlex()
      .id(`g-${node.id}`)
      .flex_none()
      .h(sub ? 24 : 28)
      .mt(sub ? 0 : 4)
      .pl(sub ? 18 : 6)
      .pr(6)
      .gap(6)
      .items_center()
      .rounded(6)
      .text_size(sub ? 11.5 : 12)
      .text_color(sub ? t.muted : t.foreground)
      .when(!sub, (el) => el.font_medium())
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_event, later) => {
        this.toggleFold(node.id);
        later.notify();
      })
      .on_mouse_down('right', () =>
        openMenu({
          kind: node.kind,
          machine: node.kind === 'machine' ? node.key : null,
          machines: this.machineKeys(),
          menu: 'group',
        }),
      )
      .child(
        icon(open ? 'chevron-down' : 'chevron-right', 11).text_color(t.dim),
      )
      .when(Boolean(machineIcon), (el) =>
        el.child(icon(machineIcon, 13).text_color(t.muted)),
      )
      .child(div().min_w(0).truncate().child(node.label))
      .child(
        div()
          .flex_none()
          .text_size(10.5)
          .text_color(t.dim)
          .when(node.total > 0, (el) => el.child(String(node.total))),
      )
      .when(offline, (el) =>
        el.child(
          div().flex_none().text_size(10.5).text_color(t.dim).child('offline'),
        ),
      )
      .child(div().flex_1())
      .when(Boolean(node.counts) && (!sub || !open), (el) =>
        el.child(countMarks(t, node.counts)),
      );
  }

  // A search shows folded ones too, as it may be one of them that matches.
  helpersOf(row) {
    return shownHelpers(row, {
      folded:
        this.result.view.helpers && this.isFolded(`h:${row.agent.address}`),
      on: focused()?.terminal ?? null,
    });
  }

  hiddenNote(t, result) {
    return hFlex()
      .id('flock-hidden')
      .flex_none()
      .px(12)
      .pb(4)
      .gap(4)
      .text_size(11)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.text_color(t.foreground))
      .tooltip(this.search.query ? 'Clear the search' : 'Clear the filters')
      .on_click((_event, later) => {
        // A search ignores the filters, so they aren't what hides these.
        if (this.search.query) this.search.close();
        else setView({ hiddenMachines: [], hiddenStatuses: [] });
        later.notify();
      })
      .child(
        this.search.query
          ? `${result.hidden} not matching · Clear search`
          : `${result.hidden} hidden · Show all`,
      );
  }

  init(_props, cx) {
    const given = props() ?? {};
    this.menu = given.menu ?? null;
    this.overlay = given.overlay ?? null;
    if (this.menu || this.overlay) {
      this.note = null;
      return;
    }
    // Folded groups and helpers, and opened tucked-away rows, per copy.
    this.folded = loadSet('folded');
    this.opened = loadSet('opened');
    // Each agent's last state and when it changed, for agents whose core
    // doesn't say (older cores on other machines).
    this.seen = loadJson('seen', {});
    this.foldAt = Date.now();
    this.hovered = null;
    this.jump = null;
    // The finished agent just looked at, until the person goes on, and the
    // terminal they were on last.
    this.held = null;
    this.lastOn = null;
    // The agents "next" has been to since they needed the person or
    // finished.
    this.visited = new Map();
    this.messages = createMessages(terminalRows);
    this.branches = new Map();
    this.width = null;
    this.lastOrder = '';
    this.scroll = ScrollHandle.new();
    // The agent or helper to scroll to once it is drawn (reveal).
    this.wanted = null;
    this.search = new Search({
      go: (address) => {
        this.reveal(address);
        goTo(address);
      },
      isNarrow: () => this.isNarrow(),
    });
    if (checking()) return;
    // Redraws now and then so the "12m" times stay right while shown.
    // eslint-disable-next-line unicorn/no-array-method-this-argument -- Herdr's timer, not Array#every.
    cx.timer.every(REDRAW_MS, (later) => {
      if (appWindow()?.visible) later.notify();
    });
    // eslint-disable-next-line unicorn/no-array-method-this-argument -- As above.
    cx.timer.every(READ_MS, (later) => {
      if (appWindow()?.visible && this.messages.tick(Date.now())) {
        later.notify();
      }
    });
    // One command at a time. Each starts the wait for the next before it is
    // handled (not awaited, so the waits don't pile up into one chain), so a
    // command that fails doesn't end listening. Stops if Herdr stops
    // answering.
    const listen = async (later) => {
      let command;
      try {
        command = await nextCommand();
      } catch {
        return;
      }
      void listen(later);
      const name = String(command).replace(COMMAND_PREFIX, '');
      if (!this.isTaken(name)) this.command(name);
      later.notify();
    };
    cx.spawn(listen);
  }

  // Whether an error cut an agent off; a usage limit says more.
  isCut({ address, status }) {
    return (
      ['done', 'idle'].includes(status) &&
      this.messages.isCut(address) &&
      !this.messages.limitOf(address)
    );
  }

  // A search shows every match, in folded groups too.
  isFolded(id) {
    return !this.search.query && this.folded.has(id);
  }

  isNarrow() {
    return this.width !== null && this.width / zoomOf() < NARROW_PX;
  }

  // Herdr gives a command to every Flock pane on screen: whether another one
  // has just carried it out. This one carries it out otherwise.
  isTaken(name) {
    const now = Date.now();
    const isSame =
      lastCommand.name === name && now - lastCommand.at < SAME_COMMAND_MS;
    if (isSame && lastCommand.by !== this) return true;
    Object.assign(lastCommand, { at: now, by: this, name });
    return false;
  }

  jumpTo(target) {
    this.see(target);
    // One without a pane is peeked at, which leaves the focus where it is.
    const hasPane = agents().some((agent) => agent.address === target);
    this.jump = hasPane
      ? null
      : { from: focused()?.terminal ?? null, to: target };
    this.reveal(target);
    goTo(target);
  }

  jumpToNext() {
    if (!this.result) return;
    const at = focused()?.terminal ?? null;
    // Peeking at a helper without a pane may leave the focus where it was;
    // the next one then comes after that helper.
    const current = this.jump?.from === at ? this.jump.to : at;
    // The one the person is on is seen as well.
    this.see(current);
    const target = nextToSee(this.result, current, this.visited);
    if (target) this.jumpTo(target);
  }

  // A finished helper without a pane turns idle once looked at, as Herdr does
  // for agents with one.
  lookAt(lone, now) {
    const isActive = Boolean(appWindow()?.active);
    const finished = lone.filter((agent) => agent.status === 'done');
    for (const agent of finished) {
      const entry = this.seen[agent.address];
      if (isActive && agent.focused && !entry.looked) {
        entry.looked = true;
        // So it stays in place, as one Herdr turned idle does (stampOf).
        entry.viewed = now;
        this.held = agent.address;
        localStorage.setItem('seen', JSON.stringify(this.seen));
      }
      if (entry.looked) agent.status = 'idle';
    }
  }

  machineKeys() {
    return (this.result?.machines ?? []).map((m) => m.key);
  }

  // A row that opens and closes the agents out of the way under it.
  moreRow(ctx, { depth, id, open, rows, text }) {
    const { t } = ctx;
    // Their own marks say it while they show.
    const asking = open
      ? 0
      : rows.filter((row) => row.asks && !row.here).length;
    return hFlex()
      .id(`tuck-${id}`)
      .flex_none()
      .h(24)
      .pl(8 + depth * 12)
      .pr(6)
      .gap(6)
      .items_center()
      .rounded(6)
      .text_size(11.5)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? 'Collapse them' : 'Show them')
      .on_click((_event, later) => {
        toggle(this.opened, id);
        saveIn('opened', this.opened, [id]);
        later.notify();
      })
      .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
      .child(div().flex_1().min_w(0).truncate().child(text))
      .when(asking > 0, (el) => el.child(askCount(t, asking)));
  }

  // Who still needs the person or a look, of those "next" has been to.
  prune(result) {
    this.visited = new Map(
      [...this.visited].filter(([address, list]) =>
        result[list].includes(address),
      ),
    );
  }

  // Puts a tab away. The one on screen stays there until the person goes on, so
  // that goes to who is next, else to the first agent of another tab: showing
  // one of this tab would bring it back.
  putAway(tab) {
    putAway(tab);
    if (tab !== focused()?.tab) return;
    const inTab = new Set(
      agents()
        .filter((agent) => agent.tab === tab)
        .map((agent) => agent.address),
    );
    const others = (list) => list.filter((address) => !inTab.has(address));
    const { finished, freed, needing, order } = this.result;
    // Nor a helper of one of them: it shows under it, which would bring it back.
    const live = terminals();
    const helpers = new Set(
      [...inTab]
        .flatMap((address) => helperTree(live, address))
        .map((h) => h.terminal.address),
    );
    const target =
      nextToSee(
        {
          finished: others(finished).filter((address) => !helpers.has(address)),
          freed: others(freed),
          needing: others(needing),
        },
        null,
        this.visited,
      ) ?? others(order).find((address) => !helpers.has(address));
    if (target) this.jumpTo(target);
  }

  render() {
    const t = theme();
    if (this.menu === 'view') return viewMenu(t);
    if (this.menu === 'row') return rowMenu(t);
    if (this.menu === 'group') return groupMenu(t);
    if (this.overlay) return setupDialog(this, t);

    const on = focused()?.terminal ?? null;
    const known = {
      agents: agents(),
      on,
      panes: panes(),
      spaces: spaces(),
      terminals: terminals(),
    };
    const lone = loneHelpers(known);
    const list = [...known.agents, ...lone];
    const now = Date.now();
    this.track(list, on, now);
    this.lookAt(lone, now);
    if (on !== this.lastOn && !isAtAgent(known.terminals, this.held, on)) {
      this.held = null;
    }
    this.lastOn = on;
    const away = new Set(
      known.spaces.flatMap((s) =>
        s.tabs.filter((tab) => tab.settled).map((tab) => tab.id),
      ),
    );
    this.branches = new Map(known.panes.map((p) => [p.pane, p.branch]));
    const result = arrange({
      aboutOf: (a) =>
        [
          this.branches.get(a.pane),
          this.messages.of(a.address)?.text,
          this.messages.limitOf(a.address) && 'usage limit',
          this.isCut(a) && CUT_OFF.short,
          this.asks(a) && 'question',
        ]
          .filter(Boolean)
          .join(' '),
      agents: list,
      asksOf: (a) => this.asks(a),
      away,
      cutOf: (a) => this.isCut(a),
      freeOf: (a) => this.freeOf(a, now),
      held: this.held,
      now,
      offline: machineStates()
        .filter((m) => m.name && m.layout === 'unavailable')
        .map((m) => m.name),
      on,
      panes: known.panes,
      query: this.search.query,
      sinceOf: (a) => this.sinceOf(a),
      terminals: known.terminals,
      view: view(),
      viewedOf: (a) => this.seen[a.address]?.viewed ?? null,
    });
    this.result = result;
    this.search.show(result.picks);
    this.prune(result);
    this.messages.want(
      list.map(({ address, since, status }) => ({ address, since, status })),
      now,
    );
    this.applyFoldRequest(result);
    const order = result.order.join('\n');
    if (order !== this.lastOrder) {
      this.lastOrder = order;
      setAgentOrder(result.order);
    }
    seeWindow();
    const narrow = this.isNarrow();
    const ctx = {
      away,
      // Each agent's and helper's row, by address (scrollTo).
      drawn: new Map(),
      firsts: countBy(
        [...result.pinned, ...flatRows(result.groups)],
        (row) => row.first,
      ),
      now,
      numbers: result.pinned.map((row) => row.agent.address),
      picked: this.search.query ? this.search.picked() : null,
      query: this.search.query,
      t,
      view: result.view,
    };
    const drawnRows = narrow ? railRows(ctx, result) : this.rows(ctx, result);
    this.scrollTo(ctx, drawnRows, narrow);

    return vFlex()
      .id('flock')
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .text_size(13)
      .on_size_change((size, later) => {
        this.width = size.width;
        this.search.resized();
        later.notify();
      })
      .when(!narrow, (el) => el.children(this.top(t, result)))
      .child(
        vFlex()
          .id('flock-list')
          .flex_1()
          .min_h(0)
          .px(narrow ? 0 : 6)
          .pb(6)
          .track_scroll(this.scroll)
          .overflow_y_scrollbar()
          .children(drawnRows),
      );
  }

  // Scrolls to an agent's or helper's row, once it is drawn.
  reveal(address) {
    this.wanted = {
      address,
      shownNarrow: null,
      until: Date.now() + REVEAL_MS,
    };
  }

  rows(ctx, result) {
    const { t } = ctx;
    const isEmpty = result.groups.every((g) => g.kind !== 'machine');
    if (isEmpty && result.total + result.away.length === 0) {
      return [
        div()
          .px(8)
          .text_size(12)
          .text_color(t.dim)
          .child(
            'No agents yet. Agents show up here once they report their status.',
          ),
      ];
    }
    const out = [];
    if (result.pinned.length > 0) {
      const node = {
        // Folded, only the header can say that one needs the person.
        counts: this.isFolded('pinned') ? pinnedCounts(result.pinned) : null,
        depth: 0,
        id: 'pinned',
        kind: 'pinned',
        label: 'Pinned',
        total: result.pinned.length,
      };
      out.push(this.header(ctx, node));
      const rows = this.isFolded('pinned')
        ? result.pinned.filter((row) => row.here)
        : result.pinned;
      out.push(...rows.flatMap((row) => this.agentRows(ctx, row, 0)));
    }
    for (const node of result.groups) out.push(...this.group(ctx, node));
    if (result.away.length > 0 && !this.search.query) {
      out.push(...this.awayRows(ctx, result.away));
    }
    if (out.length === 0) {
      out.push(
        div().px(8).text_size(12).text_color(t.dim).child('No agents match.'),
      );
    }
    return out;
  }

  // Scrolls to the highlighted match when it moved, or to the row asked for
  // (reveal), again if the sidebar folds or unfolds just then.
  scrollTo(ctx, drawn, narrow) {
    if (this.wanted && ctx.now > this.wanted.until) this.wanted = null;
    const isNew = this.wanted && this.wanted.shownNarrow !== narrow;
    const asked = isNew ? this.wanted.address : null;
    const address = this.search.takeMoved() ?? asked;
    const at = drawn.indexOf(ctx.drawn.get(address));
    if (at === -1) return;
    // One right under the first headers takes them along.
    this.scroll.scroll_to_item(at <= TOP_ITEMS ? 0 : at);
    if (address === asked) this.wanted.shownNarrow = narrow;
  }

  // Remembers that "next" has been to an agent, and why.
  see(address) {
    const list = ['needing', 'finished', 'freed'].find((name) =>
      this.result[name].includes(address),
    );
    if (list) this.visited.set(address, list);
  }

  sinceOf(agent) {
    return agent.since ?? this.seen[agent.address]?.at ?? null;
  }

  // What is remembered of an agent now (stampOf). One the person is on, in the
  // window in use, is looked at, also when its usage limit is over.
  stamp(entry, agent, { now, on }) {
    const next = stampOf(entry, agent.status, now);
    const isLooked =
      agent.address === on &&
      Boolean(appWindow()?.active) &&
      isFreed(this.freeOf(agent, now), next.viewed);
    return isLooked ? { ...next, viewed: now } : next;
  }

  // What a row says of the usage limit or the error that stopped its agent, if
  // one did.
  stopOf({ agent, since }, now) {
    return this.isCut(agent)
      ? CUT_OFF
      : limitNote(this.stoppedBy(agent), { now, since: since ?? now });
  }

  // The usage limit that stopped an agent, or null.
  stoppedBy(agent) {
    const limit =
      agent.status === 'working' ? null : this.messages.limitOf(agent.address);
    return limit && { ...limit, isRemote: machineOf(agent) !== '' };
  }

  // A search keeps every group open; a click then changes nothing.
  toggleFold(id) {
    if (this.search.query) return;
    toggle(this.folded, id);
    saveIn('folded', this.folded, [id]);
  }

  // The heading, the search box and the filter chips.
  top(t, result) {
    // Agents, not rows: a pinned helper lifts its agent's row too.
    const needing = result.needing.length;
    const finished = result.finished.length;
    const color = needing > 0 ? t.blocked : t.done;
    const heading = hFlex()
      .flex_none()
      .h(34)
      .px(12)
      .gap(6)
      .items_center()
      .child(
        div().text_size(11.5).font_medium().text_color(t.dim).child('Agents'),
      )
      .child(div().text_size(11).text_color(t.dim).child(String(result.total)))
      .when(needing + finished > 0, (el) =>
        el.child(
          div()
            .id('flock-needing')
            .px(6)
            .h(18)
            .flex()
            .items_center()
            .rounded(5)
            .bg(withAlpha(color, 0.15))
            .text_size(10.5)
            .font_semibold()
            .text_color(color)
            .cursor_pointer()
            .tooltip('Go to the next agent that needs you or finished')
            .on_click((_event, later) => {
              this.jumpToNext();
              later.notify();
            })
            .child(needing > 0 ? needText(needing) : `${finished} done`),
        ),
      )
      .child(div().flex_1())
      .child(
        iconButton(t, {
          id: 'flock-search',
          name: 'search',
          on: this.search.isOpen,
          onClick: (_event, later) => {
            this.search.toggle();
            later.notify();
          },
          tip: 'Filter agents',
        }),
      )
      .child(
        iconButton(t, {
          id: 'flock-view',
          name: 'layers',
          onClick: () => openViewMenu(),
          tip: 'Group, order and show',
        }),
      );
    return [
      heading,
      ...(this.search.isOpen || this.search.query ? [this.search.box(t)] : []),
      ...(result.view.chips ? [chips(t, result)] : []),
      ...(result.hidden > 0 ? [this.hiddenNote(t, result)] : []),
    ];
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at
  // a finished agent turns it idle, which isn't the agent doing anything.
  track(list, on, now) {
    let dirty = false;
    for (const agent of list) {
      const entry = this.seen[agent.address];
      const next = this.stamp(entry, agent, { now, on });
      if (next === entry) continue;
      this.seen[agent.address] = next;
      // Not one looked at on another Herdr.
      if (agent.address === on && entry?.done && next.viewed === now) {
        this.held = on;
      }
      dirty = true;
    }
    if (!dirty) return;
    const listed = new Set(list.map((a) => a.address));
    for (const [address, entry] of Object.entries(this.seen)) {
      if (!listed.has(address) && now - entry.at > FORGET_MS) {
        delete this.seen[address];
      }
    }
    localStorage.setItem('seen', JSON.stringify(this.seen));
  }
}
