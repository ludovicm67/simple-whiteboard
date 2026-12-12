---
"@ludovicm67/simple-whiteboard": minor
---

Fix several interaction bugs:

- Keyboard shortcuts (undo/redo, Delete/Backspace, Escape) now only apply while
  focus is inside the whiteboard, so they no longer take over the host page's
  own shortcuts, and several boards on one page stay independent. Starting an
  area export moves focus to the canvas, so Escape still cancels it.
- Deleting the selected item with Backspace no longer navigates back in Safari.
- Releasing the mouse or a stylus over the toolbar, the options panel or
  outside the board now ends the drag instead of leaving it stuck.
- Panning with the move tool is no longer lost when the window is resized.
- An item that fails to draw no longer stops the rest of the board from being
  drawn (or exported); its error is logged once.
- An undo or redo that fails part-way no longer stops the history from
  recording.
- Removing a whiteboard no longer removes other `languageChanged` listeners from
  a shared i18next instance.
