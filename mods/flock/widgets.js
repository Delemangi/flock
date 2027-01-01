import { h_flex as hFlex } from 'gpui-base';
// Small pieces the list and its menus share: icons, status marks, counts.
import { div, image, svg } from 'gpui-kit';

import { withAlpha } from './color.js';

// Herdr's own interface icons, shipped with its workspace-chrome mod.
const ICONS = 'mods/workspace-chrome';
export const icon = (name, size = 13) =>
  svg(`${ICONS}/${name}.svg`).size(size).flex_none();

// An agent's icon from Herdr's program table: a one-color glyph or a picture.
export const programIcon = (program, size, color) => {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(color)
    : image(program.icon).w(size).h(size).flex_none();
};

// A status as a small mark: a spinner, "!", a filled dot for done, a ring
// for idle, or "?" for either when it stopped with a question (`asks`). Each sits centered in the same 14 px box, so marks line up in
// one column whatever the status.
const letterMark = (letter, color) =>
  div()
    .size(14)
    .rounded(4)
    .bg(withAlpha(color, 0.15))
    .text_size(10.5)
    .font_bold()
    .text_color(color)
    .flex()
    .items_center()
    .justify_center()
    .child(letter);
const markOf = (t, status, asks) => {
  if (status === 'working') {
    return icon('spinner', 12).text_color(t.working).spin(900);
  }
  if (status === 'blocked') return letterMark('!', t.blocked);
  if (asks) return letterMark('?', status === 'done' ? t.done : t.muted);
  return status === 'done'
    ? div().size(7).rounded(4).bg(t.done)
    : div()
        .size(7)
        .rounded(4)
        .border(1.5)
        .border_color(t.idle ?? t.dim);
};

export const statusMark = (t, status, asks = false) =>
  div()
    .size(14)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .child(markOf(t, status, asks));

// A group's counts at a glance: how many need you, work, or finished. Each
// number comes before its mark, so the last mark lines up with the rows'
// marks below it.
const countMark = (t, status, count) =>
  hFlex()
    .gap(3)
    .items_center()
    .text_color(t[status])
    .child(String(count))
    .child(statusMark(t, status));

// How many of the agents out of the way ask something.
export const askCount = (t, count) =>
  hFlex()
    .flex_none()
    .gap(3)
    .items_center()
    .text_size(10.5)
    .text_color(t.muted)
    .child(String(count))
    .child(statusMark(t, 'idle', true));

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
    .border_color(on ? t.border : withAlpha(t.border, 0.5))
    .text_size(11)
    .text_color(on ? (color ?? t.muted) : t.dim)
    .when(!on, (el) => el.line_through().opacity(0.6))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(on ? `Hide ${name}` : `Show ${name}`)
    .on_click(onClick)
    .child(label);
