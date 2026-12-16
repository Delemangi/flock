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
// Every compact mark sits centered in the same 14 px box, so marks line up
// in one column whatever the status.
const markBox = (mark) =>
  div().size(14).flex_none().flex().items_center().justify_center().child(mark);

const markOf = (t, status, compact) => {
  if (status === 'working') {
    return icon('spinner', 12).text_color(t.working).spin(900);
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
    ? div().size(7).flex_none().rounded(4).bg(t.done)
    : div()
        .size(7)
        .flex_none()
        .rounded(4)
        .border(1.5)
        .border_color(t.idle ?? t.dim);
};

export const statusMark = (t, status, compact = true) =>
  compact || status !== 'blocked'
    ? markBox(markOf(t, status, true))
    : markOf(t, status, false);

// A group's counts at a glance: how many need you, work, or finished.
// A header's counts: each number, then its mark, so the last mark lines up
// with the rows' marks below it.
const countMark = (t, status, count) =>
  hFlex()
    .gap(3)
    .items_center()
    .text_color(t[status])
    .child(String(count))
    .child(statusMark(t, status));

export const countMarks = (t, counts) =>
  hFlex()
    .flex_none()
    .gap(8)
    .items_center()
    .text_size(10.5)
    .children(
      ['blocked', 'working', 'done']
        .filter((status) => counts[status] > 0)
        .map((status) => countMark(t, status, counts[status])),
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
