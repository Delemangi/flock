# Flock

Takes the place of Herdr's Agents pane: agents grouped by machine and then
space, long-idle ones collapsed into one row per machine, filter chips, search,
and a menu per row. See the repository's README for install and settings.

- Put it in, or take it out again, from "Flock" in the palette. It remembers
  the block it replaced in its props (`replaces`).
- Settings live in Herdr's shared values under `flock.view`; folded groups,
  and when each agent last changed state, in the mod's `localStorage`.
- It reads only what Herdr gives every mod (such as `agents()`,
  `terminals()` and `machines()`) and runs only Herdr's own commands.
