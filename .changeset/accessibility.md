---
"@ludovicm67/simple-whiteboard": minor
---

0.7.0 made the whiteboard usable from the keyboard and readable by screen
readers: a focusable canvas, a toolbar walked with the arrow keys, Enter to step
through the items, the arrow keys to move the selected one, and announcements
in a live region. This release goes further, so that the board can be used
with the keyboard alone, and it is designed and tested against WCAG 2.2 AA in
both themes (axe, with its WCAG 2.0, 2.1 and 2.2 A and AA rules, on every
change, and end-to-end tests of the keyboard and screen-reader behaviour).

Keyboard:

- Draw without a pointer: with a drawing tool, Enter on the board adds its
  shape in the middle of the view; so does Enter again on the chosen tool's
  toolbar button, which then moves the focus to the board. Texts and sticky
  notes open for typing. Enter on the active tool, when it cannot draw from
  the keyboard, selects it again, as a click does.
- Alt with the arrow keys resizes the selection (Shift for bigger steps), as
  the arrow keys already moved it. Each change is one undo step. When the
  selection cannot be resized, Alt with an arrow key does nothing, rather than
  making the browser go back.
- Each row of colour swatches is now a single tab stop, walked with the arrow
  keys, Home and End, like the toolbar.
- The main menu and the zoom list, which opened from the keyboard already,
  now behave as menus: Enter, Space or the arrow keys open them on an entry,
  the arrow keys, Home and End move between entries, Right and Left open and
  close a submenu, Escape closes them back on their button, and Tab moves on,
  closing them. The menu is no longer announced as an empty list.
- A click from assistive technology on the toolbar, the main menu or the zoom
  list acts like the keyboard (moving the focus into the menu, or adding the
  chosen tool's shape), however it reports its click count.
- The focus goes somewhere sensible: deleting from the panel leaves it on the board,
  the Arrange, Undo and Redo buttons keep it when they run out of moves,
  inserting a picture moves it to the board, and closing a menu from inside
  gives it back to its button. Delete and Backspace only delete from the
  canvas or the options panel, not from the toolbar or the menus.

Screen readers:

- The canvas is exposed as an application ("whiteboard"), so screen readers
  pass the board's keys through, and its description lists the shortcuts:
  Ctrl+A (Cmd+A on Apple devices) to select everything, Shift+F10 for the
  actions menu, Enter with a drawing tool, Alt+arrow keys to resize.
- More of what happens is announced: on top of selecting and deleting items,
  adding, moving and resizing them, undo and redo, changes to the stacking
  order, exporting an area (and cancelling it), inserting a picture (or failing
  to), and clearing the board. Holding an arrow key (alone, with Alt, or in the
  Width, Height and Rotation fields) announces the result once it stops, not
  at every step.
- The zoom button's name includes the zoom level, and the Clear button is no
  longer announced as a toggle.
- Everything is translated, colour names and the menu button included; the
  board's text is marked with its locale (`lang`), and language names in the
  picker with their own. The Turkish hint names the Backspace key correctly.

Seeing and pointing:

- Resize handles (corners, sides and the ends of lines) and the rotation
  handle are 24-pixel targets, so they are easier to grab (WCAG 2.2 target
  size). On an item too small for them, the resize handles shrink, so the
  item can still be dragged.
- Windows high-contrast (forced colours) mode shows the chosen tool, colour
  and zoom level.
- Swatches have an outline, and sliders a track, that contrasts at least 3:1
  with the panels, in both themes (the `--sw-swatch-outline` token).
- The toolbar tooltip stays while the pointer moves onto it, stays under its
  button on a board away from the page's left edge, and Escape hides it from
  anywhere.

For integrators and custom tools:

- `announce(message, whenKeysStop?)` on the board says something through its
  live region. With `whenKeysStop`, it waits until keys stop repeating and
  only the last such message is said.
- Tools can return `true` from `isAction()` for a button that runs a one-off
  action rather than switching to a mode, and opt into drawing from the
  keyboard with `keyboardGesture(center)`: return the press and release
  points of the drag that draws the tool's item, or `null` (the default).
- A custom tool without translations is announced by its name, as in the
  toolbar, rather than by a translation key.
