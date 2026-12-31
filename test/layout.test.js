import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  columnOf,
  copyName,
  fitHeight,
  hasFlock,
  hasHerdrAgents,
  isShipped,
  withFlock,
  withoutFlock,
} from '../mods/flock/layout.js';

// The shapes of Herdr's layouts: a personal one with the `agents` mod, and
// the default one whose sidebar draws agents with `sheet-side`.
const panels = () => ({
  children: [
    {
      children: [
        { content: { mod: 'spaces' }, id: 'spaces', type: 'block' },
        {
          content: { mod: 'agents' },
          id: 'agents',
          size: { weight: 1 },
          type: 'block',
        },
      ],
      id: 'sidebar',
      type: 'column',
    },
  ],
  floating: [
    { content: { mod: 'agents', props: { sortMenu: true } }, type: 'block' },
  ],
  type: 'row',
});

const sheet = () => ({
  children: [
    {
      content: { mod: 'sheet-side', props: { part: 'spaces' } },
      id: 'spaces',
      type: 'block',
    },
    {
      content: { mod: 'sheet-side', props: { part: 'agents' } },
      id: 'agents',
      type: 'block',
    },
  ],
  type: 'column',
});

test('Flock takes the Agents block, keeping its id and size', () => {
  const next = withFlock(panels());
  const block = next.children[0].children[1];
  assert.deepEqual(block, {
    content: { mod: 'flock', props: { replaces: { mod: 'agents' } } },
    id: 'agents',
    size: { weight: 1 },
    type: 'block',
  });
  assert.ok(hasFlock(next));
  assert.ok(!hasHerdrAgents(next.children[0]));
  assert.equal(withFlock(next), null);
});

test("Flock takes the default sidebar's agents part", () => {
  const next = withFlock(sheet());
  assert.deepEqual(next.children[1].content, {
    mod: 'flock',
    props: { replaces: { mod: 'sheet-side', props: { part: 'agents' } } },
  });
  assert.deepEqual(next.children[0], sheet().children[0]);
});

test("Herdr's pane comes back exactly", () => {
  for (const make of [panels, sheet]) {
    const back = withoutFlock(withFlock(make()));
    assert.deepEqual(back, make());
  }
  assert.equal(withoutFlock(panels()), null);
});

test('the column Flock is in, to unfold it', () => {
  const flock = { content: { mod: 'flock' }, id: 'agents', type: 'block' };
  const lists = { children: [flock], id: 'lists', type: 'column' };
  const side = {
    children: [lists],
    id: 'side',
    size: { px: 60 },
    type: 'column',
  };
  const tree = { children: [side, { id: 'work' }], id: 'root', type: 'row' };
  assert.deepEqual(columnOf(tree), { id: 'side', px: 60 });
  assert.equal(columnOf({ ...tree, children: [flock] }), null);
  assert.equal(columnOf(null), null);
});

test('no Agents pane, no change', () => {
  assert.equal(withFlock({ children: [], type: 'row' }), null);
  assert.equal(withFlock(null), null);
});

test("Herdr's own layouts get a personal copy", () => {
  assert.ok(isShipped('main'));
  assert.ok(!isShipped('main-panels'));
  assert.equal(copyName('main'), 'main-flock');
});

test('a popup is as tall as its content, or as the window allows', () => {
  assert.equal(fitHeight(600, 1_400, 1.5), 600);
  assert.equal(fitHeight(600, 760, 1.5), 490);
  assert.equal(fitHeight(600, null, 1), 600);
});
