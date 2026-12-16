// Putting Flock into the shown layout, and taking it out again.
import { layout, layouts, run, shared } from 'herdr';

import {
  copyName,
  hasFlock,
  hasHerdrAgents,
  isShipped,
  withFlock,
  withoutFlock,
} from './layout.js';

const SWITCH_WAIT_MS = 3_000;
const SWITCH_STEP_MS = 100;

export const shownLayout = () => String(shared('layout') ?? '');

const waitFor = async (later, test) => {
  for (let waited = 0; waited < SWITCH_WAIT_MS; waited += SWITCH_STEP_MS) {
    if (test()) return true;
    await later.sleep(SWITCH_STEP_MS);
  }
  return test();
};

// Where Flock stands in the shown layout: 'in', 'out' (Herdr's Agents pane is
// there) or 'none' (no Agents pane at all).
export const placement = () => {
  const tree = layout();
  if (hasFlock(tree)) return 'in';
  return hasHerdrAgents(tree) ? 'out' : 'none';
};

// Puts Flock in place of the Agents pane. Herdr's own layouts take no block
// changes, so for those it switches to a personal copy first, made once.
// Resolves to null when Flock is in, else why it isn't.
export const useFlock = async (later) => {
  const name = shownLayout();
  if (isShipped(name)) {
    const copy = copyName(name);
    if (layouts().includes(copy)) run('layout.switch', { name: copy });
    else run('layout.clone', { as: copy, name });
    if (!(await waitFor(later, () => shownLayout() === copy))) {
      return `Herdr didn't switch to "${copy}".`;
    }
  }
  if (hasFlock(layout())) return null;
  const next = withFlock(layout());
  if (!next) return 'This layout has no Agents pane to replace.';
  run('layout.set', { layout: next });
  return (await waitFor(later, () => hasFlock(layout())))
    ? null
    : "Herdr didn't take the change.";
};

// Puts Herdr's own Agents pane back. Resolves to null when it is back.
export const useHerdrAgents = async (later) => {
  const next = withoutFlock(layout());
  if (!next) return "Flock isn't in this layout's Agents pane.";
  run('layout.set', { layout: next });
  return (await waitFor(later, () => !hasFlock(layout())))
    ? null
    : "Herdr didn't take the change.";
};
