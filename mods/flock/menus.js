import { h_flex as hFlex, v_flex as vFlex } from 'gpui-base';
// The popups: the view menu (grouping, order, filters), a row's menu and a
// group's menu. Each is its own copy of the mod, opened with `props.menu`.
import { div } from 'gpui-kit';
import {
  closeOverlay,
  focused,
  openOverlay,
  props,
  run,
  setShared,
  settings,
  shared,
} from 'herdr';

import { fitHeight } from './layout.js';
import { GROUPS, machineName, normalizeView, SORTS, TUCKS } from './model.js';
import { peekAt } from './rows.js';
import { icon } from './widgets.js';

export const VIEW_KEY = 'flock.view';
export const FOLD_KEY = 'flock.fold';

export const zoomOf = () => Number(settings()?.zoom) || 1;

// The window's height, as Flock last drew in it: Herdr only promises it while
// drawing. Module scope is shared by every copy of the mod.
const seen = { height: null };
export const seeWindow = () => {
  seen.height = globalThis.window?.viewport_size().height ?? null;
};
const fitted = (height) => fitHeight(height, seen.height, zoomOf());

export const view = () => normalizeView(shared(VIEW_KEY));
export const setView = (patch) =>
  setShared(VIEW_KEY, normalizeView({ ...view(), ...patch }));

// Every copy folds or unfolds all its groups once it sees a newer request.
export const foldAll = (open) => setShared(FOLD_KEY, { at: Date.now(), open });

// Puts a tab away, or brings it back. Herdr brings it back by itself when it is
// shown, or when an agent in it finishes or needs the person.
export const putAway = (tab, away = true) =>
  run(away ? 'tab.settle' : 'tab.unsettle', { id: tab });

const close = () => closeOverlay(props().overlay);

const title = (t, text) =>
  div()
    .px(8)
    .pt(6)
    .pb(3)
    .text_size(10.5)
    .font_medium()
    .text_color(t.dim)
    .child(text);

const item = (t, { iconName = null, id, label, on = false, onClick }) =>
  hFlex()
    .id(id)
    .h(24)
    .px(8)
    .gap(8)
    .rounded(6)
    .items_center()
    .text_color(t.foreground)
    .cursor_pointer()
    .hover((el) => el.bg(t.hover))
    .on_click(onClick)
    .when(Boolean(iconName), (el) =>
      el.child(icon(iconName, 13).text_color(t.muted)),
    )
    .child(div().flex_1().truncate().child(label))
    .when(on, (el) => el.child(icon('check', 13).text_color(t.foreground)));

const choices = (t, { current, key, list, set }) =>
  list.map((choice) =>
    item(t, {
      id: `${key}-${choice.id}`,
      label: choice.label,
      on: choice.id === current,
      onClick: () => set(choice.id),
    }),
  );

const panel = (t) =>
  vFlex()
    .id('flock-menu')
    .w_full()
    .p(5)
    .bg(t.popover)
    .text_size(12.5)
    .overflow_y_scrollbar();

// The second level can't repeat the first.
const thenChoicesOf = (v) =>
  GROUPS.filter(
    (g) => g.id === 'none' || (g.id !== v.group && v.group !== 'none'),
  );

// The view menu's height, from its sections (25 px a title) and rows (24 px,
// the last 5 being the three Show rows and the two fold rows) plus the panel's
// padding, so it opens without a scrollbar when the window is tall enough. It
// is set when the menu opens: a "Then by" that appears while it is open scrolls
// instead.
const viewMenuHeight = () => {
  const v = view();
  const grouped = v.group !== 'none';
  const titles = grouped ? 6 : 5;
  const rows =
    GROUPS.length +
    (grouped ? thenChoicesOf(v).length : 0) +
    SORTS.length +
    TUCKS.length +
    5;
  return titles * 25 + rows * 24 + 16;
};

// The open view menu's overlay, so "Group and order agents" run again (from
// the palette or a key) closes it. Module scope is shared by every copy of
// the mod.
const shown = { view: null };

export const openViewMenu = () => {
  if (shown.view) {
    closeOverlay(shown.view);
    shown.view = null;
    return;
  }
  shown.view = openOverlay({
    height: fitted(viewMenuHeight()),
    kind: 'popup',
    mod: 'flock',
    props: { menu: 'view' },
    width: 240,
  });
};

// The menu's own copy calls this as it goes (picked, clicked away, Escape).
export const forgetViewMenu = (overlay) => {
  if (shown.view === overlay) shown.view = null;
};

export const viewMenu = (t) => {
  const v = view();
  const thenChoices = thenChoicesOf(v);
  return panel(t)
    .child(title(t, 'Group by'))
    .children(
      choices(t, {
        current: v.group,
        key: 'group',
        list: GROUPS,
        set: (group) => setView({ group }),
      }),
    )
    .when(v.group !== 'none', (el) =>
      el.child(title(t, 'Then by')).children(
        choices(t, {
          current: v.inner,
          key: 'inner',
          list: thenChoices,
          set: (inner) => setView({ inner }),
        }),
      ),
    )
    .child(title(t, 'Order'))
    .children(
      choices(t, {
        current: v.sort,
        key: 'sort',
        list: SORTS,
        set: (sort) => setView({ sort }),
      }),
    )
    .child(title(t, 'Collapse idle agents'))
    .children(
      choices(t, {
        current: v.tuck,
        key: 'tuck',
        list: TUCKS,
        set: (tuck) => setView({ tuck }),
      }),
    )
    .child(title(t, 'Show'))
    .child(
      item(t, {
        id: 'show-messages',
        label: 'What agents last said',
        on: v.messages,
        onClick: () => setView({ messages: !v.messages }),
      }),
    )
    .child(
      item(t, {
        id: 'show-helpers',
        label: 'Helpers under their agent',
        on: v.helpers,
        onClick: () => setView({ helpers: !v.helpers }),
      }),
    )
    .child(
      item(t, {
        id: 'show-chips',
        label: 'Filter chips',
        on: v.chips,
        onClick: () => setView({ chips: !v.chips }),
      }),
    )
    .child(
      item(t, {
        iconName: 'chevron-right',
        id: 'fold-all',
        label: 'Fold every group',
        onClick: () => {
          foldAll(false);
          close();
        },
      }),
    )
    .child(
      item(t, {
        iconName: 'chevron-down',
        id: 'unfold-all',
        label: 'Unfold every group',
        onClick: () => {
          foldAll(true);
          close();
        },
      }),
    );
};

// Whether a menu offers the machine filters: with one machine there is nothing
// to filter, unless it is hidden.
const offersMachine = (machine, machines = []) =>
  typeof machine === 'string' &&
  (machines.length > 1 || view().hiddenMachines.includes(machine));

// Machine filters: show only this one, or hide it.
const machineItems = (t, { machine, machines = [] }) => {
  if (!offersMachine(machine, machines)) return [];
  const v = view();
  const name = machineName(machine);
  const others = machines.filter((m) => m !== machine);
  const hidden = v.hiddenMachines.includes(machine);
  return [
    item(t, {
      iconName: 'monitor',
      id: 'only-machine',
      label: `Only ${name}`,
      onClick: () => {
        setView({ hiddenMachines: others });
        close();
      },
    }),
    item(t, {
      iconName: hidden ? 'plus' : 'minus',
      id: 'hide-machine',
      label: hidden ? `Show ${name}` : `Hide ${name}`,
      onClick: () => {
        setView({
          hiddenMachines: hidden
            ? v.hiddenMachines.filter((m) => m !== machine)
            : [...v.hiddenMachines, machine],
        });
        close();
      },
    }),
  ];
};

// How many rows a menu has without the machine filters. A helper without a
// pane can only be peeked at.
const baseRows = (menu, pane) => {
  if (menu !== 'row') return 2;
  return pane ? 5 : 1;
};

// A row's or a group's menu's height: its rows (24 px) and the panel's padding,
// as in viewMenuHeight. `given` is its props.
const menuHeight = ({ machine, machines, menu, pane }) =>
  (baseRows(menu, pane) + (offersMachine(machine, machines) ? 2 : 0)) * 24 + 16;

const MENU_WIDTH = 220;

// Opens a row's or a group's menu (`given` is its props).
export const openMenu = (given) =>
  openOverlay({
    height: fitted(menuHeight(given)),
    kind: 'popup',
    mod: 'flock',
    props: given,
    width: MENU_WIDTH,
  });

const act = (name, args) => () => {
  run(name, args);
  close();
};

export const rowMenu = (t) => {
  const p = props();
  const hasPane = Boolean(p.pane);
  return panel(t)
    .when(hasPane, (el) =>
      el.child(
        item(t, {
          iconName: 'terminal',
          id: 'go',
          label: 'Go to agent',
          onClick: act('pane.focus', { pane: p.pane }),
        }),
      ),
    )
    .child(
      item(t, {
        iconName: 'search',
        id: 'peek',
        label: 'Peek',
        onClick: () => {
          // First, or the menu closing takes the keyboard from the peek.
          close();
          peekAt(p.address);
        },
      }),
    )
    .when(hasPane, (el) =>
      el
        .child(
          item(t, {
            iconName: p.pinned ? 'pin-off' : 'pin',
            id: 'pin',
            label: p.pinned ? 'Unpin' : 'Pin to the top',
            onClick: act('terminal.pin', {
              pinned: !p.pinned,
              terminal: p.address,
            }),
          }),
        )
        .child(
          item(t, {
            iconName: 'square-pen',
            id: 'rename',
            label: 'Rename…',
            onClick: act('pane.rename', { pane: p.pane }),
          }),
        )
        .child(
          item(t, {
            iconName: 'archive',
            id: 'away',
            label: p.away ? 'Bring back' : 'Put away',
            onClick: () => {
              close();
              // From the tab on screen, Flock also goes on to the next agent.
              if (!p.away && p.tab === focused()?.tab) run('flock.away');
              else putAway(p.tab, !p.away);
            },
          }),
        ),
    )
    .children(machineItems(t, p));
};

export const groupMenu = (t) => {
  const p = props();
  return panel(t)
    .children(machineItems(t, p))
    .child(
      item(t, {
        iconName: 'chevron-right',
        id: 'fold-all',
        label: 'Fold every group',
        onClick: () => {
          foldAll(false);
          close();
        },
      }),
    )
    .child(
      item(t, {
        iconName: 'chevron-down',
        id: 'unfold-all',
        label: 'Unfold every group',
        onClick: () => {
          foldAll(true);
          close();
        },
      }),
    );
};
