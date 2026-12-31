// Loads the mod's view outside Herdr, with herdr.js and gpui.js in place of
// the modules Herdr provides, and finds, reads and clicks what it draws.
import { registerHooks } from 'node:module';

const FAKES = {
  'gpui-base': './gpui.js',
  'gpui-kit': './gpui.js',
  herdr: './herdr.js',
};

/* eslint-disable unicorn/no-top-level-side-effects, unicorn/no-global-object-property-assignment -- Set up before the mod loads. */
registerHooks({
  resolve: (specifier, context, next) =>
    Object.hasOwn(FAKES, specifier)
      ? {
          shortCircuit: true,
          url: new URL(FAKES[specifier], import.meta.url).href,
        }
      : next(specifier, context),
});

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  removeItem: (key) => stored.delete(key),
  setItem: (key, value) => stored.set(key, String(value)),
};
/* eslint-enable unicorn/no-top-level-side-effects, unicorn/no-global-object-property-assignment -- As before. */
export const clearStorage = () => stored.clear();

const { default: Flock } = await import('../../mods/flock/main.js');

const ignore = () => null;

// What Herdr hands a listener.
export const later = {
  notify: ignore,
  sleep: () => Promise.resolve(),
  spawn: (task) => task(later),
  stop_propagation: ignore,
  timer: { every: ignore },
};

// A copy of Flock, as Herdr opens one.
export const open = () => {
  const view = new Flock();
  view.init(null, later);
  return view;
};

export const idOf = (node) => node?.calls?.get('id') ?? null;

// An element and everything in it, in the order drawn.
const within = (node) =>
  node?.kids ? [node, ...node.kids.flatMap((kid) => within(kid))] : [node];

export const find = (node, id) =>
  within(node).find((each) => idOf(each) === id) ?? null;

export const textOf = (node) =>
  within(node)
    .filter((each) => typeof each === 'string')
    .join(' ');

export const click = (node, id) =>
  find(node, id).calls.get('on_click')({}, later);

// The ids of the list's rows, top to bottom.
export const rowsOf = (view) =>
  find(view.render(), 'flock-list').kids.map((row) => idOf(row));
