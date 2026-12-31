// Putting Flock in place of the layout's Agents pane, and back. Herdr's
// `main-panels`-style layouts show the shipped `agents` mod; its default
// `main` layout shows the agents part of `sheet-side`. Flock keeps what it
// replaced in its props, so it can be put back exactly. Free of Herdr imports
// so the Node tests can load it.

export const MOD = 'flock';

const childrenOf = (node) => [
  ...(Array.isArray(node?.children) ? node.children : []),
  ...(Array.isArray(node?.floating) ? node.floating : []),
];

const walk = (node, visit) => {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const child of childrenOf(node)) walk(child, visit);
};

const find = (tree, test) => {
  let found = null;
  walk(tree, (node) => {
    if (!found && test(node)) found = node;
  });
  return found;
};

// A block showing Herdr's own Agents pane.
const isHerdrAgents = (node) => {
  if (node?.type && node.type !== 'block') return false;
  const content = node?.content;
  return (
    (content?.mod === 'agents' && !content.props?.sortMenu) ||
    (content?.mod === 'sheet-side' && content.props?.part === 'agents')
  );
};

const isFlock = (node) => node?.content?.mod === MOD;

export const hasFlock = (tree) => find(tree, isFlock) !== null;
export const hasHerdrAgents = (tree) => find(tree, isHerdrAgents) !== null;

// A copy of the tree with `target` replaced by `change(target)`.
const replaced = (tree, target, change) => {
  const copy = (node) => {
    if (node === target) return change(node);
    if (!node || typeof node !== 'object') return node;
    const out = { ...node };
    if (Array.isArray(node.children)) out.children = node.children.map(copy);
    if (Array.isArray(node.floating)) out.floating = node.floating.map(copy);
    return out;
  };
  return copy(tree);
};

// The layout with Flock in the Agents pane's block, keeping the block's id
// and size, or null when it has no Agents pane or already shows Flock.
export const withFlock = (tree) => {
  if (hasFlock(tree)) return null;
  const block = find(tree, isHerdrAgents);
  if (!block) return null;
  return replaced(tree, block, (node) => ({
    ...node,
    content: { mod: MOD, props: { replaces: node.content } },
  }));
};

// The layout with Herdr's Agents pane back where Flock is, or null when no
// Flock block remembers what it replaced.
export const withoutFlock = (tree) => {
  const block = find(
    tree,
    (node) => isFlock(node) && node.content.props?.replaces,
  );
  if (!block) return null;
  return replaced(tree, block, (node) => ({
    ...node,
    content: node.content.props.replaces,
  }));
};

// The column Flock is in, the one a width can be set on, as { id, px }, or
// null.
export const columnOf = (tree) => {
  let found = null;
  const visit = (node, column) => {
    if (!node || typeof node !== 'object') return;
    if (isFlock(node)) found ??= column;
    for (const child of childrenOf(node)) {
      const isColumn =
        node.type === 'row' && child?.id && Number.isFinite(child.size?.px);
      visit(child, isColumn ? { id: child.id, px: child.size.px } : column);
    }
  };
  visit(tree, null);
  return found;
};

// Layouts Herdr ships and replaces on every start; `layout.set` changes only
// their clicks, so Flock goes into a personal copy of them.
const SHIPPED = new Set(['main', 'terminals', 'win98']);
export const isShipped = (name = '') => SHIPPED.has(String(name));

// Space kept between a popup and the window's top and bottom.
const POPUP_MARGIN = 8;

// A popup's height: its content's, or less in a window too short for that
// (it scrolls then). `windowPx` counts window pixels, which `zoom` scales;
// null when not known yet.
export const fitHeight = (content, windowPx, zoom) =>
  windowPx === null
    ? content
    : Math.min(content, Math.floor(windowPx / zoom) - 2 * POPUP_MARGIN);

export const copyName = (name) => `${name}-flock`;
