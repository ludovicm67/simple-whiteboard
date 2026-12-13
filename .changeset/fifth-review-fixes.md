---
"@ludovicm67/simple-whiteboard": patch
---

Fixes from the fifth pre-release review:

- The Width and Height fields keep what is being typed while the board
  redraws (a hover, a peer's change), and only apply it to the selection it
  was typed for. A value below 1 is announced as refused. The height of a
  horizontal line (or the width of a vertical one) can no longer be set: it
  only moved the line.
- Resizing an item that keeps its proportions (a circle, a text) from the
  size fields or with Alt and the arrow keys keeps its top-left corner in
  place, as `resizeSelectionTo()` says.
- A second finger on the board makes it a pinch: a shape tool no longer adds
  a shape (and a hidden empty one), the pen no longer leaves a dot, and the
  move tool no longer jumps when the fingers are lifted. Tools get a new
  `handleDrawingCancel()` hook for this; by default it ends the drawing.
- Exporting a selected area: panning or zooming between the two clicks no
  longer shifts the first corner, and only the main button picks corners (a
  right click no longer exports).
- A freehand stroke that zigzags so much that filling it would freeze the
  page for seconds (a few thousand back-and-forths, which no real stroke
  makes) is refused when it comes from outside the board, like other absurd
  items.
- The pointer, move and clear tools refuse items of their type, which only
  made invisible items that could not be selected.
- The sides of the selection box are now 24-pixel targets, like its corners.
- On a narrow board, the menu's Export and Language lists open inside the
  menu instead of off the board's edge.
- The toolbar tooltip stays while the pointer moves onto it.
- The menu is no longer announced as an empty list.
