---
"@ludovicm67/simple-whiteboard": patch
---

Fixes from a sixth review before 0.8.0:

- A text left empty never comes back with undo or redo, and dropping it no
  longer splits the undo step of a drag that ended its editing. Undo after
  emptying a text brings back what it said, and adding a text and typing in
  it are one step. Ending a text's editing (Escape, a click elsewhere) records
  what was typed as a step. Tools can say which of their items are blank with
  the new `isBlankData()` hook; `discardItem()` follows it.
- A dropped empty text is announced, and Tab out of a text's editor ends its
  editing.
- A touch that turns into a pinch is taken back whatever the tool: a sticky
  note or text no longer stays, and the eraser no longer erases. The tool the
  touch started with is chosen again.
- Exports include a text or sticky note that is being edited.
- Two flat lines selected together can be stretched apart with the Height
  field and Alt with the arrow keys, as when dragging their box; lines on one
  row still cannot.
- On a narrow board, the toolbar's keyboard hint wraps instead of being cut
  off.
- When the Width, Height or Rotation field refuses a value, it says why under
  the field, not only to screen readers. Holding an arrow key in these fields
  is announced once it stops, not at every step; `announce()` takes a second
  argument to do the same.
- A click from assistive technology on the toolbar, the main menu or the zoom
  list acts like the keyboard (moving the focus into the menu, or adding the
  chosen tool's shape), however it reports its click count.
- The demo page's footer links are 24-pixel targets on small screens.
