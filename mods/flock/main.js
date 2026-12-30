// Flock: the Agents pane, grouped by machine and then space (or by program
// or status), with filters, search, tucked-away idle agents and a menu per
// row. The same mod draws its popups (`props.menu`) and its setup dialog
// (opened from the palette).
import { h_flex as hFlex, Input, InputState, v_flex as vFlex } from 'gpui-base';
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
  settings,
  shared,
  terminals,
  theme,
} from 'herdr';

import { placement, useFlock, useHerdrAgents } from './actions.js';
import { withAlpha } from './color.js';
import {
  FOLD_KEY,
  forgetViewMenu,
  groupMenu,
  openMenu,
  openViewMenu,
  rowMenu,
  setView,
  view,
  viewMenu,
} from './menus.js';
import {
  ago,
  arrange,
  focusedRows,
  machineName,
  machineOf,
  nextNeedingYou,
  rowStatus,
  STATUS_NAMES,
  STATUSES,
  TUCKS,
} from './model.js';
import {
  chip,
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

const toggleMachine = (machine) => {
  const hidden = view().hiddenMachines;
  setView({
    hiddenMachines: hidden.includes(machine)
      ? hidden.filter((m) => m !== machine)
      : [...hidden, machine],
  });
};

const toggleStatus = (status) => {
  const hidden = view().hiddenStatuses;
  setView({
    hiddenStatuses: hidden.includes(status)
      ? hidden.filter((s) => s !== status)
      : [...hidden, status],
  });
};

// The folded sidebar: one row per agent, a line between machines.
const railRows = (ctx, result) => {
  const { t } = ctx;
  const rows = [
    ...result.pinned,
    ...result.groups.flatMap((g) => [
      ...(g.children ?? [g]).flatMap((c) => c.rows),
      ...g.tucked,
    ]),
  ];
  return rows.map((row, i) => {
    const { agent } = row;
    const pic = programIcon(agent.program, 14, t.foreground);
    return hFlex()
      .id(`r-${agent.address}`)
      .flex_none()
      .h(26)
      .mx(4)
      .gap(4)
      .justify_center()
      .items_center()
      .rounded(6)
      .when(agent.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(
        [row.name, agent.space_name, machineName(machineOf(agent))].join(' · '),
      )
      .on_click(() => run('pane.focus', { pane: agent.pane }))
      .child(
        pic ??
          div()
            .text_size(11)
            .text_color(t.muted)
            .child(String(i + 1)),
      )
      .child(statusMark(t, rowStatus(row)));
  });
};

const helperRow = (ctx, helper, depth) => {
  const { t } = ctx;
  const terminal = helper.terminal;
  const listed = agents().some((a) => a.address === terminal.address);
  const on = focused()?.terminal === terminal.address;
  const pic = programIcon(terminal.program, 13, t.foreground);
  return hFlex()
    .id(`h-${terminal.address}`)
    .flex_none()
    .h(24)
    .pl(26 + depth * 12)
    .pr(6)
    .items_center()
    .rounded(7)
    .text_size(12)
    .when(on, (el) => el.bg(t.raised))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() =>
      listed
        ? run('pane.focus', { terminal: terminal.address })
        : run('terminal.peek', { terminal: terminal.address }),
    )
    .children(
      helper.lines.map((line) =>
        div()
          .self_start()
          .mt(-4)
          .w(9)
          .h(16)
          .mr(4)
          .flex_none()
          .when(Boolean(line), (el) => el.border_l(1.5).border_color(t.input))
          .when(line === 'end' || line === 'mid', (el) =>
            el.border_b(1.5).rounded_bl(6),
          ),
      ),
    )
    .when(Boolean(pic), (el) => el.child(div().mr(6).child(pic)))
    .child(
      div()
        .flex_1()
        .truncate()
        .text_color(on ? t.foreground : t.muted)
        .child(
          String(
            terminal.name ||
              terminal.template ||
              terminal.program?.name ||
              terminal.address,
          ),
        ),
    )
    .child(statusMark(t, helper.status));
};

// The filter chips: one per status, and one per machine when there are
// several. A struck-through chip hides its rows.
const chips = (t, result) => {
  const { counts, machines, view: v } = result;
  const statusChips = STATUSES.filter(
    (s) => counts[s] > 0 || v.hiddenStatuses.includes(s),
  ).map((status) =>
    chip(t, {
      color: t[status] ?? null,
      id: `chip-${status}`,
      label: `${STATUS_NAMES[status]} ${counts[status]}`,
      name: STATUS_NAMES[status].toLowerCase(),
      on: !v.hiddenStatuses.includes(status),
      onClick: () => toggleStatus(status),
    }),
  );
  const machineChips =
    machines.length > 1
      ? machines.map((m) =>
          chip(t, {
            id: `chip-m-${m.key || 'local'}`,
            label: `${m.label} ${m.count}`,
            name: m.label,
            on: !v.hiddenMachines.includes(m.key),
            onClick: () => toggleMachine(m.key),
          }),
        )
      : [];
  return hFlex()
    .flex_none()
    .flex_wrap()
    .px(10)
    .pb(6)
    .gap(4)
    .children([...statusChips, ...machineChips]);
};

// A machine group's icon: a monitor for this computer, a server for others.
const machineIconOf = (node) => {
  if (node.kind !== 'machine') return null;
  return node.key ? 'server' : 'monitor';
};

export default class Flock extends View {
  agentRow(ctx, row, depth) {
    const { now, t } = ctx;
    const { agent } = row;
    const idle = agent.status === 'idle' && !agent.focused;
    const stale = idle && row.since !== null && now - row.since > STALE_MS;
    const hovered = this.hovered === agent.address;
    const picked = Boolean(this.query) && this.picked() === agent.address;
    const pic = programIcon(agent.program, 15, t.foreground);
    return hFlex()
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
      .tooltip(
        [row.name, agent.space_name, machineName(machineOf(agent))]
          .filter(Boolean)
          .join(' · '),
      )
      .on_click(() => run('pane.focus', { pane: agent.pane }))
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
              // Room for the space or tab after it.
              .when(Boolean(row.detail), (el) => el.max_w(115))
              .truncate()
              .text_color(idle ? t.muted : t.foreground)
              .child(row.name),
          )
          .when(Boolean(row.detail), (el) =>
            el.child(
              div()
                .flex_1()
                .min_w(0)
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
      .when(row.helpers.length > 0, (el) => el.child(this.helperFold(t, row)))
      .when(hovered, (el) => el.child(this.pinButton(t, agent)))
      .when(!hovered && row.since !== null, (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(10.5)
            .text_color(t.dim)
            .child(ago(now - row.since)),
        ),
      )
      .child(statusMark(t, agent.status));
  }

  // An agent's row, then its helpers unless folded.
  agentRows(ctx, row, depth) {
    const rows = [this.agentRow(ctx, row, depth)];
    return row.helpers.length === 0 || this.folded.has(`h:${row.agent.address}`)
      ? rows
      : [...rows, ...row.helpers.map((h) => helperRow(ctx, h, depth))];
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
    const ids = [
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
      const rows = open
        ? node.tucked
        : node.tucked.filter((row) => row.agent.focused);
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
          .child(String(node.total)),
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
    const open = !this.folded.has(key);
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
        toggle(this.folded, key);
        saveSet('folded', this.folded);
        later.notify();
      })
      .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
      .when(!open, (el) => el.child(String(row.helpers.length)));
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
    this.searching = false;
    this.hovered = null;
    this.jump = null;
    this.width = null;
    this.lastOrder = '';
    this.input = InputState.new({ placeholder: 'Filter agents' });
    this.input.on('change', (_event, later) => {
      this.query = this.input.value().trim();
      this.pick = 0;
      later.notify();
    });
    this.input.on('submit', (_event, later) => {
      // Nothing typed, nothing highlighted.
      if (!this.query) return;
      const picked = this.picked();
      const agent = agents().find((a) => a.address === picked);
      if (!agent) return;
      this.closeSearch();
      run('pane.focus', { pane: agent.pane });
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

  jumpToNeedingYou() {
    if (!this.result) return;
    const at = focused()?.terminal ?? null;
    // Going to a helper without a pane may leave the focus where it was; the
    // next one then comes after that helper.
    const current = this.jump?.from === at ? this.jump.to : at;
    const target = nextNeedingYou(this.result, current);
    this.jump = { from: at, to: target };
    if (target) run('agent.focus', { terminal: target });
  }

  machineKeys() {
    return (this.result?.machines ?? []).map((m) => m.key);
  }

  openSearch() {
    this.searching = true;
    this.input.focus();
  }

  // The highlighted search result: the arrow keys move it, Enter goes to it.
  picked() {
    const order = this.result?.order ?? [];
    return order[Math.min(this.pick, order.length - 1)] ?? null;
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

    const list = agents();
    const now = Date.now();
    this.track(list, now);
    const result = arrange({
      agents: list,
      now,
      panes: panes(),
      query: this.query,
      sinceOf: (a) => a.since ?? this.seen[a.address]?.at ?? null,
      terminals: terminals(),
      view: view(),
    });
    this.result = result;
    this.applyFoldRequest(result);
    const order = result.order.join('\n');
    if (order !== this.lastOrder) {
      this.lastOrder = order;
      setAgentOrder(result.order);
    }
    const zoom = Number(settings()?.zoom) || 1;
    const narrow = this.width !== null && this.width / zoom < NARROW_PX;
    const ctx = { now, t };

    return vFlex()
      .id('flock')
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .text_size(13)
      .on_size_change((size, later) => {
        this.width = size.width;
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
          .overflow_y_scrollbar()
          .children(narrow ? railRows(ctx, result) : this.rows(ctx, result)),
      );
  }

  rows(ctx, result) {
    const { t } = ctx;
    if (result.total === 0) {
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
        ? result.pinned.filter((row) => row.agent.focused)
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
    const last = (this.result?.order.length ?? 0) - 1;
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
            .on_click(() => this.jumpToNeedingYou())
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
