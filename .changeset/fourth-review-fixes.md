---
"@ludovicm67/simple-whiteboard": patch
---

Fix issues found in a fourth pre-release review:

- A picture source starting with an invisible character (such as U+FEFF) is
  refused, rather than being loaded as a relative URL from the page's origin.
  Pictures inserted from a file are refused when too large to decode safely,
  like imported ones, and data URLs with line breaks in their base64, the
  `image/jpg` type or parameters such as `;name=` are accepted.
- The element is now a block that fills its container's height, as the board
  always did: a `width` or `height` set on it applies, and so does `hidden`.
- Alt with an arrow key no longer makes the browser go back when the selection
  cannot be resized.
- Small items can be dragged when zoomed out: the resize handles no longer
  cover their middle.
- Enter on the active tool, when it cannot draw from the keyboard, selects it
  again, as a click does.
- Text is measured again once a web font has loaded.
- Delete and Backspace only delete from the canvas or the options panel, not
  from the toolbar or the menus, and the focus stays on the board afterwards.
  Inserting a picture moves the focus to the board too.
- Moving the selection with the arrow keys is announced, and holding an arrow
  key (or Alt and an arrow key) announces the result once.
- Exporting a selected area is announced; Enter exports the selection, or the
  view without one, and Escape announces the cancellation. The area being
  chosen follows the theme's colours.
- The context menu, the zoom list and the language list stay inside a short
  board and scroll. Opened from the keyboard with every entry disabled, the
  context menu takes the focus, so Escape closes it.
- The toolbar tooltip stays under its button on a board away from the page's
  left edge.
- Swatch outlines and slider tracks contrast at least 3:1 with the panels.
- Inserting a picture is announced, and so is a picture that could not be
  added.
