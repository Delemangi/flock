// The simpler rows: the folded sidebar's, and a helper's under its agent.
import { h_flex as hFlex } from 'gpui-base';
import { div } from 'gpui-kit';
import { agents, focused, run } from 'herdr';

import { machineName, machineOf, rowStatus } from './model.js';
import { programIcon, statusMark } from './widgets.js';

// The folded sidebar: one row per agent, a line between machines.
export const railRows = (ctx, result) => {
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
      .when(row.here, (el) => el.bg(t.selected))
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

// The helper Flock last peeked at. Module scope is shared by every copy.
const peeked = { terminal: null };

// Goes to an agent or a helper. A helper without a pane of its own can't be
// focused, only peeked at; that peek closes before going on, as it would cover
// what comes next.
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
  peeked.terminal = terminal;
  run('terminal.peek', { terminal });
};

export const helperRow = (ctx, helper, depth) => {
  const { t } = ctx;
  const terminal = helper.terminal;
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
};
