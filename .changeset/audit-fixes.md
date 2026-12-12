---
"@ludovicm67/simple-whiteboard": patch
---

Fixes from a pre-release review:

- A filled rectangle or circle is drawn with at most 2,000 hachure lines, and
  fill styles whose cost grows with the shape's area (dots, dashes, zigzags)
  are drawn as hachure. A single shared shape with a tiny `hachureGap` could
  otherwise freeze or crash every viewer's tab.
- Items keep only the options they know: unknown keys in pen, eraser and text
  options are no longer kept, exported and sent on.
- Lines and arrows with a `rotation` of their own are refused: they turn by
  moving their ends. Dragging the handle of a turned item that has its own
  handles now follows the pointer.
- Delete and Backspace remove texts and sticky notes too, like the context
  menu's Delete (typing in their editor is not affected).
- The text and sticky-note editors take the focus once, when editing starts,
  instead of pulling it back at every redraw. Escape ends editing and gives
  the focus back to the board, with the item still selected.
- The context menu's Copy and Cut fill the system clipboard even where
  `navigator.clipboard` is missing (pages served over plain HTTP). A page
  copy the system clipboard never got no longer hides something copied in
  another app afterwards.
- A picture (or a clipboard read) that finishes during a drag waits for the
  drag to end, instead of joining its undo step and switching tools.
- A cancelled touch (a system gesture, palm rejection) ends the gesture.
- The context menu's Copy, Cut and Paste are announced to screen readers,
  like their keyboard shortcuts.
