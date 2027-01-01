// Stands in for the `herdr` module: it answers from `herdr`, which a test
// fills in, and notes the commands the mod runs.
export const herdr = {};

export const reset = () => {
  Object.assign(herdr, {
    active: true,
    agents: [],
    closed: [],
    focused: null,
    layout: null,
    layouts: [],
    machines: [],
    opened: [],
    order: [],
    panes: [],
    props: {},
    ran: [],
    screens: {},
    shared: {},
    spaces: [],
    terminals: [],
    waiting: [],
  });
};
reset();

export const agents = () => herdr.agents.map((agent) => ({ ...agent }));
export const checking = () => false;
export const closeOverlay = (id) => {
  herdr.closed.push(id);
};
export const focused = () => herdr.focused;
export const layout = () => herdr.layout;
export const layouts = () => herdr.layouts;
export const machines = () => herdr.machines;
// Answered by `command` in load.js.
export const nextCommand = () =>
  new Promise((resolve) => {
    herdr.waiting.push(resolve);
  });
export const openOverlay = (given) => {
  herdr.opened.push(given);
  return `overlay-${herdr.opened.length}`;
};
export const panes = () => herdr.panes;
export const props = () => herdr.props;
export const run = (name, args) => {
  herdr.ran.push([name, args]);
  if (name === 'layout.set') herdr.layout = args.layout;
};
export const setAgentOrder = (order) => {
  herdr.order = order;
};
export const settings = () => ({});
export const shared = (key) => herdr.shared[key];
export const setShared = (key, value) => {
  herdr.shared[key] = value;
};
export const spaces = () => herdr.spaces;
export const terminalRows = (address, from, count) => {
  const rows = herdr.screens[address];
  return rows
    ? { rows: rows.slice(from, from + count), total: rows.length }
    : null;
};
export const terminals = () =>
  herdr.terminals.map((terminal) => ({ ...terminal }));
// Every color is its own name.
export const theme = () =>
  new Proxy({}, { get: (_target, name) => `#${String(name)}` });
export const window = () => ({ active: herdr.active, visible: true });
