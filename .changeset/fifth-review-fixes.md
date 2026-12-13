---
"@ludovicm67/simple-whiteboard": patch
---

Fixes from the fifth pre-release review:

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
- On a narrow board, the menu's Export and Language lists open inside the
  menu instead of off the board's edge.
- The toolbar tooltip stays while the pointer moves onto it.
- The menu is no longer announced as an empty list.
