// The search box: what is typed, the highlighted match, and unfolding a
// sidebar too narrow for it meanwhile.
import { h_flex as hFlex, Input, InputState } from 'gpui-base';
import { div } from 'gpui-kit';
import { layout, run, shared } from 'herdr';

import { columnOf } from './layout.js';
import { pickAt, pickOf } from './model.js';
import { icon } from './widgets.js';

// The first match.
const FIRST_PICK = { address: null, at: 0 };
// The sidebar's width when a search unfolds it and Herdr has none saved.
const SIDEBAR_PX = 268;

export class Search {
  // `go` goes to the match picked; `isNarrow` says whether the sidebar has no
  // room for the box.
  constructor({ go, isNarrow }) {
    this.isNarrow = isNarrow;
    this.isOpen = false;
    this.query = '';
    this.pick = FIRST_PICK;
    // The matches last drawn, by address.
    this.picks = [];
    // The folded sidebar's column, while the search unfolds it.
    this.rail = null;
    this.focusSoon = false;
    // Whether the highlight moved, so the list scrolls to it.
    this.moved = false;
    this.input = InputState.new({ placeholder: 'Filter agents' });
    this.input.on('change', (_event, later) => {
      this.query = this.input.value().trim();
      this.pick = FIRST_PICK;
      this.moved = Boolean(this.query);
      later.notify();
    });
    this.input.on('submit', (_event, later) => {
      // Nothing typed, nothing highlighted.
      if (!this.query) return;
      const picked = this.picked();
      if (!picked) return;
      this.close();
      go(picked);
      later.notify();
    });
  }

  box(t) {
    return hFlex()
      .id('flock-search-box')
      .flex_none()
      .on_key_down((event, later) => this.key(event, later))
      .mx(10)
      .mb(4)
      .h(28)
      .px(8)
      .gap(6)
      .items_center()
      .rounded(7)
      .border(1)
      .border_color(t.input)
      .bg(t.background)
      .child(icon('search', 13).text_color(t.dim))
      .child(
        Input.new(this.input)
          .flex_1()
          .h_full()
          .text_size(12)
          .text_color(t.foreground),
      )
      .child(
        div()
          .id('flock-clear')
          .p(2)
          .rounded(4)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip('Clear')
          .on_click((_event, later) => {
            this.close();
            later.notify();
          })
          .child(icon('x', 12)),
      );
  }

  close() {
    this.input.set_value('');
    this.query = '';
    this.pick = FIRST_PICK;
    this.isOpen = false;
    this.input.blur();
    this.focusSoon = false;
    // Folded again if the search unfolded it.
    if (this.rail) run('layout.resize', this.rail);
    this.rail = null;
  }

  // Up and Down move the highlight (shown only with something typed, when
  // every match is drawn), Escape puts the search box away.
  key(event, later) {
    const keystroke =
      this.query || event.keystroke === 'escape' ? event.keystroke : null;
    switch (keystroke) {
      case 'down':
        this.movePick(1);
        break;
      case 'escape':
        this.close();
        break;
      case 'up':
        this.movePick(-1);
        break;
      default:
        return;
    }
    this.moved = Boolean(this.query);
    later.stop_propagation();
    later.notify();
  }

  // Moves the highlight, which then stays on that agent while results come and
  // go.
  movePick(step) {
    const at = this.picks.indexOf(this.picked()) + step;
    this.pick = pickAt(
      this.picks,
      Math.max(0, Math.min(at, this.picks.length - 1)),
    );
  }

  open() {
    // A folded sidebar has no room for the box, so it unfolds meanwhile.
    if (this.isNarrow()) {
      const column = columnOf(layout());
      if (!column) return;
      this.rail = column;
      const px = shared('sidebar.width') ?? SIDEBAR_PX;
      run('layout.resize', { id: column.id, px });
      this.focusSoon = true;
      this.isOpen = true;
      return;
    }
    this.isOpen = true;
    this.input.focus();
  }

  // The highlighted match: the arrow keys move it, Enter goes to it.
  picked() {
    return pickOf(this.picks, this.pick);
  }

  // The box can take the keyboard once there is room for it. A sidebar folded
  // during a search ends it, as the rail has no room to say what is missing.
  resized() {
    if (this.isNarrow()) {
      if (this.focusSoon || !(this.isOpen || this.query)) return;
      this.rail = null;
      this.close();
      return;
    }
    if (!this.focusSoon) return;
    this.focusSoon = false;
    this.input.focus();
  }

  // Takes the matches about to be drawn, keeping the highlight on its agent.
  show(picks) {
    this.picks = picks;
    if (this.query) this.pick = pickAt(picks, picks.indexOf(this.picked()));
  }

  // The match to scroll to when the highlight moved, once; else null.
  takeMoved() {
    const picked = this.moved && this.query ? this.picked() : null;
    this.moved = false;
    return picked;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }
}
