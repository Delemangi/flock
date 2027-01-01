// The simpler rows: the folded sidebar's, and a helper's under its agent.
import { h_flex as hFlex } from 'gpui-base';
import { div } from 'gpui-kit';
import { agents, focused, run } from 'herdr';

import {
  agentTitle,
  ago,
  machineName,
  machineOf,
  railParts,
  rowStatus,
  STATUS_NAMES,
} from './model.js';
import { startOf } from './summary.js';
import { programIcon, statusMark } from './widgets.js';

// The helper Flock last peeked at. Module scope is shared by every copy.
const peeked = { terminal: null };

// Goes to an agent or a helper. A helper without a pane of its own can't be
// focused, only peeked at; that peek closes before going on, as it would cover
// what comes next.
export const peekAt = (terminal) => {
  peeked.terminal = terminal;
  run('terminal.peek', { terminal });
};

export const goTo = (terminal) => {
  const here = focused();
  const isPeeking =
    peeked.terminal !== null &&
    here?.terminal === peeked.terminal &&
    here.pane === null;
  if (isPeeking && terminal === peeked.terminal) return;
  if (isPeeking) run('overlay.close');
  peeked.terminal = null;
  if (agents().some((a) => a.address === terminal)) {
    run('agent.focus', { terminal });
    return;
  }
  peekAt(terminal);
};

// What a row's mark says when it is a helper's.
const HELPER_NEWS = {
  blocked: 'a helper needs you',
  working: 'a helper is working',
};

// A tooltip is one line, however long.
const MOST_SAID = 110;
const cut = (text) =>
  text.length > MOST_SAID ? `${startOf(text, MOST_SAID - 1)}…` : text;

// A row's tooltip: what it is, its own title when the row has another name,
// the usage limit that stopped it, what it last said, its branch, its status and for how long, and what its mark
// says about a helper.
export const rowTip = (
  { now },
  row,
  { branch = null, limit = null, mark, said = null },
) => {
  const { agent, since } = row;
  const title = agentTitle(agent);
  const status = STATUS_NAMES[agent.status];
  return [
    row.name,
    title !== row.name && title,
    limit?.tip,
    said && cut(said),
    agent.space_name,
    branch,
    machineName(machineOf(agent)),
    since === null ? status : `${status} for ${ago(now - since)}`,
    mark !== agent.status && HELPER_NEWS[mark],
  ]
    .filter(Boolean)
    .join(' · ');
};

const railLine = (t) => div().flex_none().h(1).mx(10).my(4).bg(t.border);

// The folded sidebar: one row per agent, with a line between railParts.
export const railRows = (ctx, result) => {
  const { t } = ctx;
  const parts = railParts(result);
  const starts = new Set(parts.slice(1).map((rows) => rows[0]));
  return parts.flat().flatMap((row, i) => {
    const { agent } = row;
    const pic = programIcon(agent.program, 14, t.foreground);
    const drawn = hFlex()
      .id(`r-${agent.address}`)
      .flex_none()
      .h(26)
      .mx(4)
      .gap(4)
      .justify_center()
      .items_center()
      .rounded(6)
      .when(row.here, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(rowTip(ctx, row, { mark: rowStatus(row) }))
      .on_click(() => goTo(agent.address))
      .child(
        pic ??
          div()
            .text_size(11)
            .text_color(t.muted)
            .child(String(i + 1)),
      )
      .child(statusMark(t, rowStatus(row)));
    ctx.drawn.set(agent.address, drawn);
    return starts.has(row) ? [railLine(t), drawn] : [drawn];
  });
};

export const helperRow = (ctx, helper, depth) => {
  const { t } = ctx;
  const terminal = helper.terminal;
  const on = focused()?.terminal === terminal.address;
  const picked = ctx.picked === terminal.address;
  const pic = programIcon(terminal.program, 13, t.foreground);
  const drawn = hFlex()
    .id(`h-${terminal.address}`)
    .flex_none()
    .h(24)
    .pl(26 + depth * 12)
    .pr(6)
    .items_center()
    .rounded(7)
    .text_size(12)
    .when(on, (el) => el.bg(t.raised))
    .when(picked && !on, (el) => el.bg(t.hover))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => goTo(terminal.address))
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
  // One with a row of its own is found there.
  if (!ctx.drawn.has(terminal.address)) {
    ctx.drawn.set(terminal.address, drawn);
  }
  return drawn;
};
