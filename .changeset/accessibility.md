---
"@ludovicm67/simple-whiteboard": minor
---

The whiteboard can now be used with the keyboard alone and with a screen
reader. It is designed and tested against WCAG 2.2 AA in both themes (axe,
with its WCAG 2.0, 2.1 and 2.2 A and AA rules, on every change, and end-to-end
tests of the keyboard and screen-reader behaviour).

Keyboard:

- Draw without a pointer: with a drawing tool, Enter on the board adds its
  shape in the middle of the view; so does Enter again on the chosen tool's
  toolbar button, which then moves the focus to the board. Texts and sticky
  notes open for typing.
- Alt with the arrow keys resizes the selection (Shift for bigger steps), the
  arrow keys move it, and Enter and Space walk through the items. Each change
  is one undo step.
- The toolbar and each row of colour swatches are a single tab stop, walked
  with the arrow keys, Home and End.
- The main menu and the zoom list behave as menus: Enter, Space or the arrow
  keys open them on an entry, the arrow keys, Home and End move between
  entries, Right and Left open and close a submenu, Escape closes them back on
  their button, and Tab moves on, closing them.
- The focus goes somewhere sensible: deleting from the panel leaves it on the board,
  the Arrange, Undo and Redo buttons keep it when they run out of moves, and
  closing a menu from inside gives it back to its button.

Screen readers:

- The canvas is exposed as an application ("whiteboard"), so screen readers
  pass the board's keys through, and its description lists the shortcuts:
  Ctrl+A (Cmd+A on Apple devices) to select everything, Shift+F10 for the
  actions menu, Enter with a drawing tool, Alt+arrow keys to resize.
- What happens is announced: items added, selected, moved, resized or
  deleted, undo and redo, changes to the stacking order, and clearing the
  board.
- The zoom button's name includes the zoom level, and the Clear button is no
  longer announced as a toggle.
- Everything is translated, colour names and the menu button included; the
  board's text is marked with its locale (`lang`), and language names in the
  picker with their own. The Turkish hint names the Backspace key correctly.

Seeing and pointing:

- Resize handles (corners, sides and the ends of lines) and the rotation
  handle are 24-pixel targets, so they are easier to grab (WCAG 2.2 target
  size).
- Windows high-contrast (forced colours) mode shows the chosen tool, colour
  and zoom level.
- Swatches have an outline that contrasts at least 3:1 with the panels, in
  both themes (the `--sw-swatch-outline` token), and Escape hides the
  toolbar tooltip from anywhere.

For integrators and custom tools:

- `announce(message)` on the board says something through its live region.
- Tools can return `true` from `isAction()` for a button that runs a one-off
  action rather than switching to a mode, and opt into drawing from the
  keyboard with `keyboardGesture(center)`: return the press and release
  points of the drag that draws the tool's item, or `null` (the default).
- A custom tool without translations is announced by its name, as in the
  toolbar, rather than by a translation key.
