# Agent notes

Flock is one Herdr mod, `mods/flock/`, that takes the place of Herdr's
Agents pane. Read `README.md` for its behavior.

## Layout

- `model.js`: everything the pane shows and in what order: the view
  settings, filters, grouping, tucking away long-idle agents, helpers, each
  row's text, and the order `agent.next` follows. Pure: no Herdr imports.
- `color.js`: theme colors with an opacity (`withAlpha`). Pure.
- `layout.js`: putting Flock in place of the Agents block (`agents`, or
  `sheet-side` with `part: "agents"`) and back. Pure.
- `actions.js`: runs those changes on the shown layout, cloning Herdr's own
  layouts first.
- `summary.js`: what an agent last said, from the lines on its screen. Pure.
- `stops.js`: the usage limit or error that stopped an agent, from the same
  lines. Pure.
- `messages.js`: which screens to read when, and what they said. Pure: it gets
  Herdr's `terminalRows` from `main.js`.
- `limit.js`: when an agent stopped by a usage limit can go on. Pure.
- `zones.js`: how far the time zones of other machines are from UTC. Pure.
- `agent-row.js`: an agent's row.
- `rows.js`: the simpler rows: the folded sidebar's, and a helper's.
- `main.js`: the view. The same mod draws its popups (`props.menu`: `view`,
  `row`, `group`) and, opened as a dialog from the palette, its setup dialog.
- `search.js`: the search box, and unfolding a narrow sidebar for it.
- `setup.js`: the setup dialog.
- `filters.js`: the filter chips above the list.
- `menus.js`: the popups, and the shared view settings (`flock.view`).
- `widgets.js`: icons, status marks, counts and chips.

## Runtimes

- Every module runs in Herdr's QuickJS runtime, not Node. There is no
  `Intl`, `Temporal`, `structuredClone`, `process` or `node:*` module there.
- `herdr`, `gpui-kit` and `gpui-base` are provided by Herdr at runtime. The
  authoritative API is the `herdr.d.ts` shipped with the installed app.
- `mods/flock/package.json` marks the modules as ES modules once the mod is
  copied out of this repo; keep it.
- The mod must be installed as `mods/flock`: its popups open the mod by that
  name.

## Rules

- Keep `model.js`, `layout.js`, `color.js`, `summary.js`, `stops.js`,
  `messages.js`, `limit.js` and `zones.js` free of Herdr imports so the Node tests can load them.
- Never append opacity digits to a theme color: a theme can give one that
  already has an opacity. Use `withAlpha`.
- Flock only reads what Herdr gives every mod and runs Herdr's own commands;
  it starts no processes and reads no files.
- Never store or log what an agent said. Reading a wide screen takes a few
  milliseconds, so read one at a time.
- The agent you're on and pinned agents are never hidden by a filter, and the
  agent you're on shows under its group's header when that is folded. The
  agent you're on stays among the collapsed idle agents, shown under their
  row even when it is closed, so going to it doesn't move it.
- A row is one line: how many agents fit matters more than what each one says.
- Looking at an agent, or a count changing, never moves a row.
- A helper you're on counts as its agent being the one you're on.
- A search looks through every agent, and going to the next agent that needs
  you reaches every one, whatever the filters hide.
- Write Flock's own code; don't copy from Herdr's shipped mods, which have no
  license. Using their icons by path is fine.

## Checks

```sh
npm run validate             # syntax check, ESLint, Prettier on Markdown, tests
herdr-app check mods/flock   # loads the mod in Herdr
```

`test/screen.test.js` draws the real view with a stand-in for Herdr
(`test/screen/`) and clicks through it: add a test there for a bug in what the
pane shows or does. Neither it nor `herdr-app check` renders the view, so also
verify UI changes in Herdr (`herdr-app shot` saves the window).
