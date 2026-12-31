// Flock: the Agents pane, grouped by machine and then space (or by program
// or status), with filters, search, tucked-away idle agents and a menu per
// row. The same mod draws its popups (`props.menu`) and its setup dialog
// (opened from the palette).
import {
  h_flex as hFlex,
  Input,
  InputState,
  ScrollHandle,
  v_flex as vFlex,
} from 'gpui-base';
import { div, View } from 'gpui-kit';
import {
  agents,
  window as appWindow,
  checking,
  focused,
  layout,
  machines as machineStates,
  nextCommand,
  panes,
  props,
  run,
  setAgentOrder,
  shared,
  spaces,
  terminals,
  theme,
} from 'herdr';

import { placement, useFlock, useHerdrAgents } from './actions.js';
import { withAlpha } from './color.js';
import { chips, toggleStatus } from './filters.js';
import { columnOf } from './layout.js';
import {
  FOLD_KEY,
  forgetViewMenu,
  groupMenu,
  openMenu,
  openViewMenu,
  rowMenu,
  seeWindow,
  setView,
  view,
  viewMenu,
  zoomOf,
} from './menus.js';
import {
  ago,
  arrange,
  focusedRows,
  loneHelpers,
  machineOf,
  markStatus,
  nextNeedingYou,
  shownHelpers,
  STATUSES,
  TUCKS,
} from './model.js';
import { goTo, helperRow, railRows, rowTip } from './rows.js';
import {
  countMarks,
  icon,
  iconButton,
  programIcon,
  statusMark,
} from './widgets.js';

// Narrower than this (a sidebar folded to its rail) only icons and marks fit.
const NARROW_PX = 150;
// Commands come as "flock.<command>".
const COMMAND_PREFIX = /^flock[.:]/u;
// Times on the rows say minutes at most, so a redraw a minute is enough.
const REDRAW_MS = 60_000;
// When a state change is forgotten once its agent is gone.
const FORGET_MS = 30 * 86_400_000;
// An idle agent this long untouched is drawn fainter.
const STALE_MS = 86_400_000;

// The most of a row's text its name takes when a longer detail (its space, tab
// or folder) follows, which has the rest. A detail of a few letters is always
// whole, and the name has all it leaves.
const NAME_SHARE = '75%';
const SHORT_DETAIL = 6;
// How long a row to scroll to may take to be drawn: going to an agent in a
// folded group draws it once Herdr has moved there.
const REVEAL_MS = 2_000;
// The headers that can be over the first agent: its group's and its space's.
const TOP_ITEMS = 2;
// The sidebar's width when a search unfolds it and Herdr has none saved.
const SIDEBAR_PX = 268;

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

const saveSet = (key, set) => {
  if (set.size === 0) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify([...set]));
};

const toggle = (set, value) => {
  if (set.has(value)) set.delete(value);
  else set.add(value);
};

const tuckText = (tuck) =>
  tuck === '1d' ? 'idle for over a day' : 'idle for over an hour';

// A machine group's icon: a monitor for this computer, a server for others.
const machineIconOf = (node) => {
  if (node.kind !== 'machine') return null;
  return node.key ? 'server' : 'monitor';
};

export default class Flock extends View {
  agentRow(ctx, row, depth) {
    const { now, t } = ctx;
    const { agent } = row;
    const mark = markStatus(row, this.helpersOf(row));
    const idle = mark === 'idle' && !row.here;
    const stale = idle && row.since !== null && now - row.since > STALE_MS;
    // A helper without a pane can't be pinned.
    const canPin = this.hovered === agent.address && Boolean(agent.pane);
    const picked = ctx.picked === agent.address;
    const pic = programIcon(agent.program, 15, t.foreground);
    const isShort = String(row.detail ?? '').length <= SHORT_DETAIL;
    const drawn = hFlex()
      .id(`a-${agent.address}`)
      .flex_none()
      .h(28)
      .pl(8 + depth * 12)
      .pr(6)
      .gap(8)
      .items_center()
      .rounded(7)
      .when(agent.focused, (el) => el.bg(t.selected))
      .when(picked && !agent.focused, (el) => el.bg(t.hover))
      .when(stale, (el) => el.opacity(0.65))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_hover((on, later) => {
        if (on) this.hovered = agent.address;
        else if (this.hovered === agent.address) this.hovered = null;
        later.notify();
      })
      .tooltip(rowTip(ctx, row, mark))
      .on_click(() => goTo(agent.address))
      .on_mouse_down('right', () =>
        openMenu({
          address: agent.address,
          machine: machineOf(agent),
          machines: this.machineKeys(),
          menu: 'row',
          pane: agent.pane,
          pinned: agent.pinned,
        }),
      )
      .when(Boolean(pic), (el) => el.child(pic))
      .child(
        hFlex()
          .flex_1()
          .min_w(0)
          .gap(5)
          .items_center()
          .child(
            div()
              .min_w(0)
              .when(!isShort, (name) => name.flex_none().max_w(NAME_SHARE))
              .truncate()
              .text_color(idle ? t.muted : t.foreground)
              .child(row.name),
          )
          .when(Boolean(row.detail), (el) =>
            el.child(
              div()
                .when(isShort, (detail) => detail.flex_none())
                .when(!isShort, (detail) => detail.flex_1().min_w(0))
                .truncate()
                .text_size(11.5)
                .text_color(t.dim)
                .child(`· ${row.detail}`),
            ),
          ),
      )
      .when(Boolean(row.machine), (el) =>
        el.child(
          div().flex_none().text_size(10).text_color(t.dim).child(row.machine),
        ),
      )
      .when(ctx.view.helpers && row.helpers.length > 0, (el) =>
        el.child(this.helperFold(t, row)),
      )
      .when(canPin, (el) => el.child(this.pinButton(t, agent)))
      .when(!canPin && row.since !== null, (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(10.5)
            .text_color(t.dim)
            .child(ago(now - row.since)),
        ),
      )
      .child(statusMark(t, mark));
    ctx.drawn.set(agent.address, drawn);
    return drawn;
  }

  // An agent's row, then its helpers; folded, only the one you're on.
  agentRows(ctx, row, depth) {
    return [
      this.agentRow(ctx, row, depth),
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
    // Unfolding also takes the groups not drawn now (all idle, or filtered
    // out); helpers ("h:") have folds of their own.
    const ids = request.open
      ? [...this.folded].filter((id) => !id.startsWith('h:'))
      : [
          'pinned',
          ...result.groups.flatMap((g) => [
            g.id,
            ...(g.children ?? []).map((c) => c.id),
          ]),
        ];
    for (const id of ids) {
      if (request.open) this.folded.delete(id);
      else this.folded.add(id);
    }
    saveSet('folded', this.folded);
  }

  // The view menu going (picked, clicked away or Escape) lets the next
  // "Group and order agents" open it again.
  close() {
    if (this.menu === 'view') forgetViewMenu(this.overlay);
  }

  closeSearch() {
    this.input.set_value('');
    this.query = '';
    this.pick = 0;
    this.searching = false;
    this.input.blur();
    this.focusSoon = false;
    // Folded again if the search unfolded it.
    if (this.rail) run('layout.resize', this.rail);
    this.rail = null;
  }

  command(name) {
    switch (name) {
      case 'idle':
        toggleStatus('idle');
        break;
      case 'next':
        this.jumpToNeedingYou();
        break;
      case 'search':
        // A second "Filter agents" with nothing typed puts the box away.
        if (this.searching && !this.query) this.closeSearch();
        else this.openSearch();
        break;
      case 'view':
        openViewMenu();
        break;
      // No default
    }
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
      const open = Boolean(this.query) || this.opened.has(node.id);
      if (!this.query) out.push(this.tuckRow(ctx, { depth, node, open }));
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
        // A search keeps every group open; a click then changes nothing.
        if (this.query) return;
        toggle(this.folded, node.id);
        saveSet('folded', this.folded);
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

  // The helpers' fold: open, a chevron; folded, how many, in the most urgent
  // helper's color.
  helperFold(t, row) {
    const key = `h:${row.agent.address}`;
    const open = !this.isFolded(key);
    const top = STATUSES.find((s) => row.helpers.some((h) => h.status === s));
    return hFlex()
      .id(`fold-${row.agent.address}`)
      .flex_none()
      .h(18)
      .px(3)
      .gap(2)
      .items_center()
      .rounded(4)
      .text_size(10.5)
      .text_color(open ? t.dim : (t[top] ?? t.dim))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? 'Fold helpers' : 'Show helpers')
      .on_click((_event, later) => {
        later.stop_propagation();
        // As with a group's header.
        if (this.query) return;
        toggle(this.folded, key);
        saveSet('folded', this.folded);
        later.notify();
      })
      .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
      .when(!open, (el) => el.child(String(row.helpers.length)));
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
      .tooltip(this.query ? 'Clear the search' : 'Clear the filters')
      .on_click((_event, later) => {
        // A search ignores the filters, so they aren't what hides these.
        if (this.query) this.closeSearch();
        else setView({ hiddenMachines: [], hiddenStatuses: [] });
        later.notify();
      })
      .child(
        this.query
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
    this.query = '';
    this.pick = 0;
    this.rail = null;
    this.focusSoon = false;
    this.searching = false;
    this.hovered = null;
    this.jump = null;
    this.width = null;
    this.lastOrder = '';
    this.scroll = ScrollHandle.new();
    // The agent or helper to scroll to once it is drawn (reveal).
    this.wanted = null;
    this.revealPicked = false;
    this.input = InputState.new({ placeholder: 'Filter agents' });
    this.input.on('change', (_event, later) => {
      this.query = this.input.value().trim();
      this.pick = 0;
      this.revealPicked = Boolean(this.query);
      later.notify();
    });
    this.input.on('submit', (_event, later) => {
      // Nothing typed, nothing highlighted.
      if (!this.query) return;
      const picked = this.picked();
      if (!picked) return;
      this.closeSearch();
      this.reveal(picked);
      goTo(picked);
      later.notify();
    });
    if (checking()) return;
    // Redraws now and then so the "12m" times stay right while shown.
    // eslint-disable-next-line unicorn/no-array-method-this-argument -- Herdr's timer, not Array#every.
    cx.timer.every(REDRAW_MS, (later) => {
      if (appWindow()?.visible) later.notify();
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
      this.command(String(command).replace(COMMAND_PREFIX, ''));
      later.notify();
    };
    cx.spawn(listen);
  }

  // A search shows every match, in folded groups too.
  isFolded(id) {
    return !this.query && this.folded.has(id);
  }

  isNarrow() {
    return this.width !== null && this.width / zoomOf() < NARROW_PX;
  }

  jumpToNeedingYou() {
    if (!this.result) return;
    const at = focused()?.terminal ?? null;
    // Peeking at a helper without a pane may leave the focus where it was;
    // the next one then comes after that helper.
    const current = this.jump?.from === at ? this.jump.to : at;
    const target = nextNeedingYou(this.result, current);
    if (!target) return;
    this.jump = { from: at, to: target };
    this.reveal(target);
    goTo(target);
  }

  // A finished helper without a pane turns idle once looked at, as Herdr does
  // for agents with one.
  lookAt(lone) {
    const finished = lone.filter((agent) => agent.status === 'done');
    for (const agent of finished) {
      const entry = this.seen[agent.address];
      if (agent.focused && !entry.looked) {
        entry.looked = true;
        localStorage.setItem('seen', JSON.stringify(this.seen));
      }
      if (entry.looked) agent.status = 'idle';
    }
  }

  machineKeys() {
    return (this.result?.machines ?? []).map((m) => m.key);
  }

  openSearch() {
    // A folded sidebar has no room for the box, so it unfolds meanwhile.
    if (this.isNarrow()) {
      const column = columnOf(layout());
      if (!column) return;
      this.rail = column;
      const px = shared('sidebar.width') ?? SIDEBAR_PX;
      run('layout.resize', { id: column.id, px });
      this.focusSoon = true;
      this.searching = true;
      return;
    }
    this.searching = true;
    this.input.focus();
  }

  // The highlighted search result: the arrow keys move it, Enter goes to it.
  picked() {
    const picks = this.result?.picks ?? [];
    return picks[Math.min(this.pick, picks.length - 1)] ?? null;
  }

  pinButton(t, agent) {
    return div()
      .id(`pin-${agent.address}`)
      .flex_none()
      .p(2)
      .rounded(4)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(agent.pinned ? 'Unpin' : 'Pin to the top')
      .on_click((_event, later) => {
        later.stop_propagation();
        run('terminal.pin', { pinned: !agent.pinned, terminal: agent.address });
        this.hovered = null;
        later.notify();
      })
      .child(icon(agent.pinned ? 'pin-off' : 'pin', 12));
  }

  render() {
    const t = theme();
    if (this.menu === 'view') return viewMenu(t);
    if (this.menu === 'row') return rowMenu(t);
    if (this.menu === 'group') return groupMenu(t);
    if (this.overlay) return this.setup(t);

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
    this.track(list, now);
    this.lookAt(lone);
    const result = arrange({
      agents: list,
      now,
      offline: machineStates()
        .filter((m) => m.name && m.layout === 'unavailable')
        .map((m) => m.name),
      on,
      panes: known.panes,
      query: this.query,
      sinceOf: (a) => a.since ?? this.seen[a.address]?.at ?? null,
      terminals: known.terminals,
      view: view(),
    });
    this.result = result;
    this.applyFoldRequest(result);
    const order = result.order.join('\n');
    if (order !== this.lastOrder) {
      this.lastOrder = order;
      setAgentOrder(result.order);
    }
    seeWindow();
    const narrow = this.isNarrow();
    const ctx = {
      // Each agent's and helper's row, by address (scrollTo).
      drawn: new Map(),
      now,
      picked: this.query ? this.picked() : null,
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
        // The search box can take the keyboard once there is room for it.
        if (this.focusSoon && !this.isNarrow()) {
          this.focusSoon = false;
          this.input.focus();
        }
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
    if (isEmpty && result.total === 0) {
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
        counts: null,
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
    const address = this.revealPicked ? ctx.picked : asked;
    this.revealPicked = false;
    const at = drawn.indexOf(ctx.drawn.get(address));
    if (at === -1) return;
    // One right under the first headers takes them along.
    this.scroll.scroll_to_item(at <= TOP_ITEMS ? 0 : at);
    if (address === asked) this.wanted.shownNarrow = narrow;
  }

  searchBox(t) {
    return hFlex()
      .id('flock-search')
      .flex_none()
      .on_key_down((event, later) => this.searchKey(event, later))
      .mx(10)
      .mb(4)
      .h(28)
      .px(8)
      .gap(6)
      .items_center()
      .rounded(7)
      .border(1)
      .border_color(t.input)
      .bg(t.background)
      .child(icon('search', 13).text_color(t.dim))
      .child(
        Input.new(this.input)
          .flex_1()
          .h_full()
          .text_size(12)
          .text_color(t.foreground),
      )
      .child(
        div()
          .id('flock-clear')
          .p(2)
          .rounded(4)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip('Clear')
          .on_click((_event, later) => {
            this.closeSearch();
            later.notify();
          })
          .child(icon('x', 12)),
      );
  }

  // Up and Down move the highlight (shown only with something typed, when
  // every match is drawn), Escape puts the search box away.
  searchKey(event, later) {
    const last = (this.result?.picks.length ?? 0) - 1;
    const keystroke =
      this.query || event.keystroke === 'escape' ? event.keystroke : null;
    switch (keystroke) {
      case 'down':
        this.pick = Math.max(0, Math.min(this.pick + 1, last));
        break;
      case 'escape':
        this.closeSearch();
        break;
      case 'up':
        this.pick = Math.max(0, Math.min(this.pick, last) - 1);
        break;
      default:
        return;
    }
    this.revealPicked = Boolean(this.query);
    later.stop_propagation();
    later.notify();
  }

  // The dialog the palette's "Flock" opens: put Flock in place of the
  // layout's Agents pane, or put Herdr's back.
  setup(t) {
    const where = placement();
    const busy = this.busy === true;
    const text = {
      in: "Flock shows this layout's agents. Herdr's own Agents pane can come back at any time.",
      none: 'This layout has no Agents pane for Flock to take over.',
      out: "Flock can take the place of this layout's Agents pane: agents grouped by machine and space, with filters, search and collapsed idle agents. On Herdr's own layouts it makes a personal copy first.",
    }[where];
    const act = (later) => {
      this.busy = true;
      this.note = null;
      later.notify();
      later.spawn(async (task) => {
        const why =
          where === 'in' ? await useHerdrAgents(task) : await useFlock(task);
        this.busy = false;
        this.note =
          why ??
          (where === 'in'
            ? "Herdr's Agents pane is back."
            : 'Flock is in place.');
        task.notify();
      });
    };
    return vFlex()
      .id('flock-setup')
      .size_full()
      .p(18)
      .gap(12)
      .bg(t.popover)
      .text_size(12.5)
      .text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child('Flock'))
      .child(div().text_color(t.muted).child(text))
      .when(where !== 'none', (el) =>
        el.child(
          div()
            .id('flock-act')
            .flex_none()
            .self_start()
            .px(12)
            .h(30)
            .flex()
            .items_center()
            .rounded(7)
            .bg(t.solid)
            .text_color(t.solid_foreground)
            .font_medium()
            .when(busy, (b) => b.opacity(0.6))
            .cursor_pointer()
            .on_click((_event, later) => {
              if (!busy) act(later);
            })
            .child(
              where === 'in'
                ? "Use Herdr's Agents pane"
                : 'Use Flock for the Agents pane',
            ),
        ),
      )
      .when(Boolean(this.note), (el) =>
        el.child(div().text_color(t.dim).child(this.note)),
      );
  }

  // The heading, the search box and the filter chips.
  top(t, result) {
    const needing = result.counts.blocked;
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
      .when(needing > 0, (el) =>
        el.child(
          div()
            .id('flock-needing')
            .px(6)
            .h(18)
            .flex()
            .items_center()
            .rounded(5)
            .bg(withAlpha(t.blocked, 0.15))
            .text_size(10.5)
            .font_semibold()
            .text_color(t.blocked)
            .cursor_pointer()
            .tooltip('Go to the next agent that needs you')
            .on_click((_event, later) => {
              this.jumpToNeedingYou();
              later.notify();
            })
            .child(`${needing} need${needing === 1 ? 's' : ''} you`),
        ),
      )
      .child(div().flex_1())
      .child(
        iconButton(t, {
          id: 'flock-search',
          name: 'search',
          on: this.searching,
          onClick: (_event, later) => {
            if (this.searching) this.closeSearch();
            else this.openSearch();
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
      ...(this.searching || this.query ? [this.searchBox(t)] : []),
      ...(result.view.chips ? [chips(t, result)] : []),
      ...(result.hidden > 0 ? [this.hiddenNote(t, result)] : []),
    ];
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at
  // a finished agent turns it idle, which isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const agent of list) {
      const state = agent.status === 'done' ? 'idle' : agent.status;
      if (this.seen[agent.address]?.s === state) continue;
      this.seen[agent.address] = { at: now, s: state };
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

  tuckRow(ctx, { depth, node, open }) {
    const { t } = ctx;
    const tuck = TUCKS.find((x) => x.id === this.result.view.tuck)?.id;
    const n = node.tucked.length;
    return hFlex()
      .id(`tuck-${node.id}`)
      .flex_none()
      .h(24)
      .pl(8 + depth * 12)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(6)
      .text_size(11.5)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? 'Collapse them' : 'Show them')
      .on_click((_event, later) => {
        toggle(this.opened, node.id);
        saveSet('opened', this.opened);
        later.notify();
      })
      .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
      .child(`${n} ${n === 1 ? 'agent' : 'agents'} ${tuckText(tuck)}`);
  }
}
