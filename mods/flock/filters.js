// The filter chips above the list, and what a click on one does.
import { h_flex as hFlex } from 'gpui-base';

import { setView, view } from './menus.js';
import { STATUS_NAMES, STATUSES } from './model.js';
import { chip } from './widgets.js';

const toggleMachine = (machine) => {
  const hidden = view().hiddenMachines;
  setView({
    hiddenMachines: hidden.includes(machine)
      ? hidden.filter((m) => m !== machine)
      : [...hidden, machine],
  });
};

export const toggleStatus = (status) => {
  const hidden = view().hiddenStatuses;
  setView({
    hiddenStatuses: hidden.includes(status)
      ? hidden.filter((s) => s !== status)
      : [...hidden, status],
  });
};

// The filter chips: one per status, and one per machine when there are
// several. A struck-through chip hides its rows.
export const chips = (t, result) => {
  const { counts, machines, view: v } = result;
  // Every status, without its count, so the chips never wrap differently and
  // move the list as agents start and finish.
  const statusChips = STATUSES.map((status) =>
    chip(t, {
      color: counts[status] > 0 ? (t[status] ?? null) : t.dim,
      id: `chip-${status}`,
      label: STATUS_NAMES[status],
      name: `${STATUS_NAMES[status].toLowerCase()} (${counts[status]})`,
      on: !v.hiddenStatuses.includes(status),
      onClick: () => toggleStatus(status),
    }),
  );
  const machineChips =
    machines.length > 1
      ? machines.map((m) =>
          chip(t, {
            id: `chip-m-${m.key || 'local'}`,
            label: m.count > 0 ? `${m.label} ${m.count}` : m.label,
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
