import { h_flex as hFlex } from 'gpui-base';
// Small pieces the list and its menus share: icons, status marks, counts.
import { div, image, svg } from 'gpui-kit';

// Herdr's own interface icons, shipped with its workspace-chrome mod.
export const ICONS = 'mods/workspace-chrome';
export const icon = (name, size = 13) =>
  svg(`${ICONS}/${name}.svg`).size(size).flex_none();

// An agent's icon from Herdr's program table: a one-color glyph or a picture.
export const programIcon = (program, size, color) => {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(color)
    : image(program.icon).w(size).h(size).flex_none();
};

// A status as a small mark: a spinner, "!" (or "Needs you" when there is
// room), a filled dot for done, a ring for idle.
export const statusMark = (t, status, compact = true) => {
  if (status === 'working') {
    return icon('spinner', 12).mx(1).text_color(t.working).spin(900);
  }
  if (status === 'blocked') {
    const mark = div()
      .flex_none()
      .rounded(4)
      .bg(`${t.blocked}26`)
      .text_size(10.5)
      .font_bold()
      .text_color(t.blocked)
      .flex()
      .items_center()
      .justify_center();
    return compact
      ? mark.size(14).child('!')
      : mark.px(6).h(18).font_semibold().child('Needs you');
  }
  return status === 'done'
    ? div().size(7).mx(3).flex_none().rounded(4).bg(t.done)
    : div()
        .size(7)
        .mx(3)
        .flex_none()
        .rounded(4)
        .border(1.5)
        .border_color(t.idle ?? t.dim);
};

// A group's counts at a glance: how many need you, work, or finished.
export const countMarks = (t, counts) =>
  hFlex()
    .flex_none()
    .gap(7)
    .items_center()
    .text_size(10.5)
    .when(counts.blocked > 0, (el) =>
      el.child(
        hFlex()
          .gap(3)
          .items_center()
          .text_color(t.blocked)
          .child(statusMark(t, 'blocked'))
          .child(String(counts.blocked)),
      ),
    )
    .when(counts.working > 0, (el) =>
      el.child(
        hFlex()
          .gap(2)
          .items_center()
          .text_color(t.working)
          .child(statusMark(t, 'working'))
          .child(String(counts.working)),
      ),
    )
    .when(counts.done > 0, (el) =>
      el.child(
        hFlex()
          .gap(1)
          .items_center()
          .text_color(t.done)
          .child(statusMark(t, 'done'))
          .child(String(counts.done)),
      ),
    );

// A small button with an icon, for the header.
export const iconButton = (t, { id, name, on = false, onClick, tip }) =>
  div()
    .id(id)
    .flex_none()
    .p(3)
    .rounded(5)
    .text_color(on ? t.foreground : t.dim)
    .when(on, (el) => el.bg(t.hover))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip)
    .on_click(onClick)
    .child(icon(name, 14));

// A filter chip: on shows the rows, off (struck through) hides them.
export const chip = (t, { color = null, id, label, name, on, onClick }) =>
  div()
    .id(id)
    .flex_none()
    .px(7)
    .h(20)
    .flex()
    .items_center()
    .rounded(10)
    .border(1)
    .border_color(on ? t.border : `${t.border}80`)
    .text_size(11)
    .text_color(on ? (color ?? t.muted) : t.dim)
    .when(!on, (el) => el.line_through().opacity(0.6))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(on ? `Hide ${name}` : `Show ${name}`)
    .on_click(onClick)
    .child(label);
