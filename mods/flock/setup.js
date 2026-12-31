import { v_flex as vFlex } from 'gpui-base';
import { div } from 'gpui-kit';

import { placement, useFlock, useHerdrAgents } from './actions.js';

// The dialog the palette's "Flock" opens: put Flock in place of the
// layout's Agents pane, or put Herdr's back.
export const setupDialog = (flock, t) => {
  const where = placement();
  const busy = flock.busy === true;
  const text = {
    in: "Flock shows this layout's agents. Herdr's own Agents pane can come back at any time.",
    none: 'This layout has no Agents pane for Flock to take over.',
    out: "Flock can take the place of this layout's Agents pane: agents grouped by machine and space, with filters, search and collapsed idle agents. On Herdr's own layouts it makes a personal copy first.",
  }[where];
  const act = (later) => {
    flock.busy = true;
    flock.note = null;
    later.notify();
    later.spawn(async (task) => {
      const why =
        where === 'in' ? await useHerdrAgents(task) : await useFlock(task);
      flock.busy = false;
      flock.note =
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
    .when(Boolean(flock.note), (el) =>
      el.child(div().text_color(t.dim).child(flock.note)),
    );
};
