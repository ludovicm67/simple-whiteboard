---
"@ludovicm67/simple-whiteboard": minor
---

The board and its tools start up, come and go more reliably:

- `ready` now fires once the tool elements have registered, including tools
  loaded by a separate script. Items imported in a `ready` listener are kept,
  instead of being skipped with "Tool not found". An element in the tools
  slot that is still not defined after 10 seconds no longer holds `ready`
  back: it is left out, with a warning, and registers if defined later.
- The selection tool is active at load, and shown as pressed in the toolbar.
- Clear is a one-off action: it never stays the active tool. The tool in use
  stays active, and cancelling the dialog keeps the selection and the text
  being edited.
- `setCurrentTool(name)` returns whether the tool exists: an unknown name is
  ignored, with a warning. Picking the active tool again changes nothing.
  Called before `ready`, it takes effect once the tools have registered.
- Tool elements register as soon as they are connected, and leave the board
  when they are taken out of it. A tool element outside a board no longer
  throws, and one moved to another board works there. New method:
  `unregisterTool(tool)`.
- `confirm()` resolves `false` when the board is not in the page, or is taken
  out of it while the dialog is open, instead of never settling and blocking
  the board's keys. Its button labels default to "OK" and "Cancel".
- Enter or Space on the picture button opens the file chooser, as a click
  does.
- `fitToContent()` leaves a board with no size (hidden, or not in the page)
  as it is, instead of zooming out to 25%.
- The colour swatch element is now named `simple-whiteboard-color-select`, so
  it no longer clashes with another library's `color-select`, and its
  `color-click` event stays inside the board. Loading a second copy of the
  library no longer throws on the elements it already defined.
- `getSelectionSize()` is documented and typed with the `x` and `y` it
  returns.
