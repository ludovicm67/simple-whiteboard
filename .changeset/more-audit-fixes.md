---
"@ludovicm67/simple-whiteboard": patch
---

Fix more issues found while reviewing the release:

- A sticky note, pen stroke, eraser stroke or text without colours (from a peer
  or a saved board) no longer breaks the options panel or the dark theme: it
  gets the tool's default colours.
- Delete and Backspace no longer remove a text or sticky note whose editor is
  still open after the focus moved back to the board.
- Rectangles, circles, lines and arrows only keep the Rough.js options the
  board checks. A tiny line dash no longer stalls Safari, and options that make
  Rough.js throw no longer skew everything drawn after them.
- Pen and eraser points only keep their coordinates.
- Unchecked fields named like `Object` methods (`toString`, `constructor`, …)
  are checked like any other.
- Removing one of several boards on a page no longer stops the others from
  noticing a copy made in another window.
- A stylus released outside the board now ends the stroke.
- Accessibility: copying and cutting from the menu are announced even where the
  browser's copy command is missing, and so are Select all, Duplicate and
  Delete from the context menu. Keys pressed in the context menu no longer
  reach the board (Delete there used to remove the selection). The board's
  text carries its locale as `lang`, and the floating panels are more opaque,
  so their muted text stays readable over the drawing.
