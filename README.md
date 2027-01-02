![Flock](banner.png)

# Flock

A [Herdr](https://herdr.dev) mod that takes the place of Herdr's Agents pane
and keeps many agents on many machines easy to tell apart:

- **Grouped by machine, then space.** This computer comes first, then each
  machine by name. A machine Herdr can't reach says "offline", and stays in
  the list even when none of its agents are known. Group by space, program or
  status instead, with or without a second level.
- **Each row says what it's about**, on one line: the project, then the agent's
  title. Hover a row for the rest: its branch and the question it asks, its
  recap or its last message.
- **Waiting for your answer.** An agent that stopped with a question ("Shall I
  merge it?") has a "?" in place of its dot, blue until you look at it and gray
  after, until it works again. "Next" goes to those, helpers too, before the other finished
  ones, a row of collapsed agents counts them, and searching "question" finds them all.
- **Out of usage.** A Claude Code, Codex or OpenCode agent that a usage limit stopped says "limit
  21:40" (or the day) in amber in place of its time, and "limit over" once you
  can tell it to go on. From then it stays in view, however long it was idle,
  and "next" goes to it, until you have been to it. Hover it to see whether it
  goes on by itself. The time
  is the one on this machine's clock; for a machine in a time zone Flock doesn't
  know it is that machine's, and never says "limit over". Codex and OpenCode don't name their
  time zone, so theirs counts as this machine's; one that gives no time says just "limit".
  Search "usage limit" to find them all.
- **Cut off.** An agent that an error stopped halfway (a lost connection, an overloaded
  provider) says "cut off" in amber in place of its time until it goes on, and "next" goes to it
  before the finished ones. Search "cut off" to find them all.
- **The ones you need, at hand.** Pinned agents stay on top in the same order,
  numbered, so a key can go to each (see [Keys](#keys)).
- **Put away.** The archive button on a row (or its menu, or a key) takes the
  agent's tab off the list while it keeps running, and goes on to the next one
  when you were on it. It comes back when it finishes, needs you, or you go to
  it. "3 put away" at the end of the list shows them.
- **Quiet agents out of the way.** Agents idle for over an hour (or a day, or
  never; your choice) go under one "4 agents idle for over an hour" row at the end of
  their machine, so spaces where nothing is going on take no room. Going to
  one leaves it where it is. Idle agents untouched for a day are drawn
  fainter.
- **What needs you, first.** Rows go by who needs you, then by the latest change; or
  by last change, name or space order. Looking at an agent never
  moves it; grouped by status, a finished one goes to Idle once you go on. The heading says how many agents need
  you, or else how many finished; click it, or run "Go to the next agent that
  needs you or finished" from the palette. It goes to those that need you, then
  to the finished ones you haven't looked at, those cut off first and then those
  with a question, then
  to those whose usage limit is over, also
  those a filter hides. The list scrolls to the one you go to.
- **Filters.** Chips for every status and each machine hide or show their rows.
  The search box looks through every agent, hidden by a chip or not, and
  matches every word against the row's name, space, tab, title, program,
  machine, status, branch, helpers and what it last said. A search also shows matches in folded groups,
  collapsed idle agents and folded helpers; ↑ and ↓ pick one and scroll to it, Enter goes to it and puts the box
  away, and so does Escape without going anywhere. The chips never hide the
  agent you're on or pinned agents. On a folded sidebar, a search unfolds it
  until you're done; folding it ends the search.
- **Counts at a glance.** Each machine's header shows how many agents need
  you, work, or finished; a folded space shows its own. A folded group still
  shows the agent you're on.
- **Rows that read the same** in a group say their tab, or in one tab their
  folder or pane.
- **A menu per row** (right-click): go to it, peek, pin, rename, put away, and with
  several machines, show only its machine or hide it. Right-click a machine
  for the machine filters and to fold or unfold every group.
- **Helpers** (sub-agents) show under their agent, with tree lines, and fold
  away. A helper that needs you lifts its agent to the top, and its agent's
  row shows the "!" while the helper itself is folded away or hidden. One
  started from a plain terminal, not by an agent, gets a row of its own.

The order Flock draws is the order Herdr's "next agent" and "previous agent"
keys follow, the pinned agents first. On a sidebar folded to its rail, Flock shows each agent's icon
and status, with a line after the pinned ones and, grouped by machine, between
machines.

![Flock in Herdr's sidebar](preview.png)

## Install

Requires Herdr 0.1.21 or newer. From a clone:

```sh
npm run install:mod
herdr-app check "$HOME/.config/herdr-app/mods/flock"
```

Then open the palette, run "Flock" and click **Use Flock for the Agents
pane**. Flock takes the Agents pane's place, keeping its size; the same
dialog's **Use Herdr's Agents pane** puts Herdr's back exactly as it was.
Herdr's own Herdr layout can't be changed, so Flock switches to a personal copy
named `main-flock` first (made once). If the dialog closes while Herdr
switches, open it again and click once more. Herdr's Terminals and Herdr 98
layouts have no Agents pane, so Flock can't be used in them.

The script installs into `$HERDR_APP_HOME` (default `~/.config/herdr-app`, or, run
in WSL, the folder of Herdr on Windows when that works in the distribution or no
Linux Herdr is used there).
To update, pull and run it again; it also removes files the mod no longer
ships.

## Settings

The layers button in the pane's heading (or "Group and order agents" in the
palette) opens the view menu. Every copy of Flock shares these settings:

| Setting              | Choices                                         | Default         |
| -------------------- | ----------------------------------------------- | --------------- |
| Group by             | Machine, Space, Program, Status, Nothing        | Machine         |
| Then by              | Space, Program, Status, Nothing                 | Space           |
| Order                | Needs you first, Last change, Name, Space order | Needs you first |
| Collapse idle agents | Never, After an hour, After a day               | After an hour   |
| Helpers              | under their agent, or hidden                    | shown           |
| Filter chips         | shown or hidden                                 | shown           |

A group of one agent goes without its own header; the row names its space
instead, unless the agent has the same name. Folded groups are
remembered.

## Palette

| Command                                         | Does                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Flock                                           | opens the dialog to put Flock in, or take it out                                          |
| Go to the next agent that needs you or finished | goes to those that need you, then the finished ones, then those whose usage limit is over |
| Pin or unpin this agent                         | keeps the agent you're on at the top, or not                                              |
| Put this agent away                             | takes the tab you're on off the list and goes on                                          |
| Filter agents                                   | opens the search box (again: puts it away)                                                |
| Show or hide idle agents                        | toggles the Idle chip                                                                     |
| Group and order agents                          | opens the view menu (again: closes it)                                                    |

Herdr unloads Flock while the sidebar is hidden, so these work only while it is
shown or folded to its rail.

## Keys

Bind any of them in `keys.json` as `flock.<command>` (`next`, `pin`, `away`,
`search`, `idle`, `view`). `agent.select:1` goes to the first agent in the
list, so with agents pinned, to the one numbered 1. On Windows and Linux, for
example:

```json
"alt-shift-n": "flock.next",
"alt-shift-a": "flock.away",
"alt-shift-p": "flock.pin",
"alt-!": "agent.select:1",
"alt-@": "agent.select:2"
```

`alt-!` is Alt+Shift+1 on a US keyboard: Herdr sees the character that Shift
gives. On macOS, use `cmd-alt-n`, `cmd-alt-1` and so on.

## How it works

Flock reads Herdr's live `agents()`, `terminals()` (for helpers) and `panes()`
(for folders) on every change and draws them grouped, and
redraws once a minute so the "12m" times stay right. An agent's time
comes from Herdr, or, for older cores on other machines that don't report it,
from when Flock saw its state change. It sets the order Herdr's next and
previous agent keys follow to the order it draws. What an agent last said comes
from the text on its screen, read again every half minute while it works, then every two minutes until a
quarter of an hour after it stops (longer while it says that a limit stopped it), and kept only in memory. Flock sends nothing anywhere and
starts no processes.

## Development

```sh
npm ci
npm run validate  # syntax check, ESLint (eslint-config-imperium), Prettier on Markdown, tests
npm run format    # ESLint --fix and Prettier on Markdown
npm test          # the tests only
```

- `mods/flock/`: the mod, as installed. No runtime dependencies.
- `test/`: Node tests for the grouping, filters and layout changes, and for the
  pane as drawn, with a stand-in for Herdr (`screen/`).
- `scripts/`: the syntax check (`check.js`) and the installer (`install.js`).
- `AGENTS.md`: runtime limits and rules for coding agents.

CI runs ESLint and the tests through the shared
[workflows](https://github.com/Delemangi/.github/tree/main/.github/workflows),
plus the tests on macOS and Windows with the latest Node LTS, on Linux, macOS
and Windows with Node 24, and a load check in Herdr itself.

## License

This project is licensed under the terms of the MIT license. Flock is
written against Herdr's public mod API and uses the interface icons Herdr
ships with its own `workspace-chrome` mod.
