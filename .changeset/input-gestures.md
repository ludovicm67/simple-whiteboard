---
"@ludovicm67/simple-whiteboard": patch
---

Pointer, touch and keyboard input fixes.

- A drag stays with the tool it started with: picking another tool during it
  (from a shortcut or the API) ends it first, a right-click during it does
  nothing, and on a Mac, `Ctrl`+click opens the context menu without drawing.
- A drag no longer stays stuck when the middle button is pressed during it, or
  when the button is released outside the window. `Escape` cancels a drag,
  putting back what it drew or moved.
- Touch: a finger resting on the toolbar no longer turns a drawing into a
  pinch, two fingers starting on the same point no longer break the zoom, and
  fingers draw where they are when the page scales the board with a CSS
  transform. A tap gives the board the focus, and a finger can drag an item
  it was not on before.
- Touch: with the selection or move tool, a long press opens the context menu
  (the drawing tools keep drawing under a finger held still), and a double tap
  on a text or a sticky note edits it.
- Shortcuts work while a slider or a colour field of the options panel has
  the focus (the arrow keys stay the slider's), on layouts without Latin
  letters (`Ctrl`+`Z` with a Cyrillic layout), and for `[` and `]` typed with
  `AltGr`. The context menu key's own event keeps the selection.
- Picking a tool leaves "export selected area" mode, and leaving it gives the
  tool its cursor back. A pinch while picking the area pans and zooms instead
  of exporting.
- The eraser circle stays under the pointer when the view is scrolled or
  zoomed with the wheel, and goes when the pointer leaves the board or the
  finger is lifted.
- A picture dropped on the board is added where it is dropped, instead of the
  browser opening it in place of the page.
- `Ctrl`+wheel without a vertical scroll no longer zooms, and `setZoom()` and
  `setZoomAtPoint()` ignore values that are not finite numbers.
