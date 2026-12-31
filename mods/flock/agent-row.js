// An agent's row: on one line its space and name, how long ago it changed and
// its status; one that is going on, finished or pinned also says, on a second
// line, what it last said or asks.
import { h_flex as hFlex, v_flex as vFlex } from 'gpui-base';
import { div } from 'gpui-kit';
import { run } from 'herdr';

import { openMenu } from './menus.js';
import { ago, hasMessage, machineOf, markStatus, STATUSES } from './model.js';
import { goTo, rowTip } from './rows.js';
import { icon, programIcon, statusMark } from './widgets.js';

// An idle agent this long untouched is drawn fainter.
const STALE_MS = 86_400_000;
// The most of a row's text its first part takes when a longer second one
// follows. A second part of a few letters is always whole, and the first has
// all it leaves.
const FIRST_SHARE = '75%';
// With what it last said under it, a row's second part matters less.
const FIRST_SHARE_TALL = '90%';
const SHORT = 6;
// A first part this long leaves a second one no room worth using, unless
// another row starts the same: then the second one tells them apart.
const LONG = 20;
const FIRST_SHARE_ALIKE = '55%';

const rowButton = (flock, t, { id, name, onClick, tip }) =>
  div()
    .id(id)
    .flex_none()
    .p(2)
    .rounded(4)
    .text_color(t.dim)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip)
    .on_click((_event, later) => {
      later.stop_propagation();
      onClick();
      flock.hovered = null;
      later.notify();
    })
    .child(icon(name, 12));

// What a row offers while the pointer is on it: put it away, and pin it.
const buttons = (flock, t, agent) => [
  rowButton(flock, t, {
    id: `away-${agent.address}`,
    name: 'archive',
    onClick: () => flock.putAway(agent.tab),
    tip: 'Put away until it finishes or needs you',
  }),
  rowButton(flock, t, {
    id: `pin-${agent.address}`,
    name: agent.pinned ? 'pin-off' : 'pin',
    onClick: () =>
      run('terminal.pin', { pinned: !agent.pinned, terminal: agent.address }),
    tip: agent.pinned ? 'Unpin' : 'Pin to the top',
  }),
];

// The helpers' fold: open, a chevron; folded, how many, in the most urgent
// helper's color.
const helperFold = (flock, t, row) => {
  const key = `h:${row.agent.address}`;
  const open = !flock.isFolded(key);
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
      flock.toggleFold(key);
      later.notify();
    })
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
    .when(!open, (el) => el.child(String(row.helpers.length)));
};

const note = (t, text) =>
  div().flex_none().text_size(10.5).text_color(t.dim).child(text);

const shareOf = ({ isAlike, tall }) => {
  if (isAlike) return FIRST_SHARE_ALIKE;
  return tall ? FIRST_SHARE_TALL : FIRST_SHARE;
};

// The row's words: its first part, then the second, fainter, and what tells it
// from one that reads the same.
const words = (t, row, { idle, isAlike, tall }) => {
  const isFull = tall && !isAlike && row.first.length > LONG;
  const second = isFull ? '' : (row.second ?? '');
  const isShort = second.length <= SHORT;
  return hFlex()
    .flex_1()
    .min_w(0)
    .gap(5)
    .items_center()
    .child(
      div()
        .min_w(0)
        .when(!isShort, (el) =>
          el.flex_none().max_w(shareOf({ isAlike, tall })),
        )
        .truncate()
        .text_color(idle ? t.muted : t.foreground)
        .child(row.first),
    )
    .when(second !== '', (el) =>
      el.child(
        div()
          .when(isShort, (part) => part.flex_none())
          .when(!isShort, (part) => part.flex_1().min_w(0))
          .truncate()
          .text_size(11.5)
          .text_color(t.dim)
          .child(second),
      ),
    )
    .when(Boolean(row.detail), (el) => el.child(note(t, `· ${row.detail}`)));
};

// A pinned agent's number, for the keys that go to it (agent.select).
const badge = (t, number) =>
  div()
    .flex_none()
    .px(4)
    .h(14)
    .flex()
    .items_center()
    .rounded(4)
    .border(1)
    .border_color(t.border)
    .text_size(9.5)
    .text_color(t.muted)
    .child(String(number));

const MOST_KEYS = 9;

export const agentRow = (flock, ctx, row, depth) => {
  const { now, t } = ctx;
  const { agent } = row;
  const mark = markStatus(row, flock.helpersOf(row));
  const idle = mark === 'idle' && !row.here;
  const stale = idle && row.since !== null && now - row.since > STALE_MS;
  // A helper without a pane can't be pinned or put away.
  const isHovered = flock.hovered === agent.address && Boolean(agent.pane);
  const picked = ctx.picked === agent.address;
  const pic = programIcon(agent.program, 15, t.foreground);
  const says = ctx.view.messages && hasMessage(row);
  const said = says ? flock.messages.of(agent.address) : null;
  const branch = flock.branchOf(agent);
  const second = says ? (said?.text ?? branch) : null;
  const number = ctx.query ? 0 : ctx.numbers.indexOf(agent.address) + 1;
  const line = hFlex()
    .h(second ? 22 : 28)
    .gap(8)
    .items_center()
    .when(Boolean(pic), (el) => el.child(pic))
    .child(
      words(t, row, {
        idle,
        isAlike: ctx.firsts.get(row.first) > 1,
        tall: Boolean(second),
      }),
    )
    .when(Boolean(row.machine), (el) => el.child(note(t, row.machine)))
    .when(ctx.view.helpers && row.helpers.length > 0, (el) =>
      el.child(helperFold(flock, t, row)),
    )
    .when(isHovered, (el) => el.children(buttons(flock, t, agent)))
    .when(!isHovered && number > 0 && number <= MOST_KEYS, (el) =>
      el.child(badge(t, number)),
    )
    .when(!isHovered && row.since !== null, (el) =>
      el.child(note(t, ago(now - row.since))),
    )
    .child(statusMark(t, mark));
  const drawn = vFlex()
    .id(`a-${agent.address}`)
    .flex_none()
    .h(second ? 43 : 28)
    .pl(8 + depth * 12)
    .pr(6)
    .rounded(7)
    .when(agent.focused, (el) => el.bg(t.selected))
    .when(picked && !agent.focused, (el) => el.bg(t.hover))
    .when(stale, (el) => el.opacity(0.65))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_hover((on, later) => {
      if (on) flock.hovered = agent.address;
      else if (flock.hovered === agent.address) flock.hovered = null;
      later.notify();
    })
    .tooltip(rowTip(ctx, row, { branch, mark, said: said?.text }))
    .on_click(() => goTo(agent.address))
    .on_mouse_down('right', () =>
      openMenu({
        address: agent.address,
        away: ctx.away.has(agent.tab),
        machine: machineOf(agent),
        machines: flock.machineKeys(),
        menu: 'row',
        pane: agent.pane,
        pinned: agent.pinned,
        tab: agent.tab,
      }),
    )
    .child(line)
    .when(Boolean(second), (el) =>
      el.child(
        div()
          .pl(pic ? 23 : 0)
          .pr(6)
          .truncate()
          .text_size(11.5)
          .text_color(said?.isQuestion ? t.foreground : t.muted)
          .child(second),
      ),
    );
  ctx.drawn.set(agent.address, drawn);
  return drawn;
};
