---
"@ludovicm67/simple-whiteboard": minor
---

Sharper and lighter rendering:

- The board is sharp on HiDPI (Retina) screens: the canvas now has one pixel
  per device pixel instead of one per CSS pixel, and follows changes of the
  screen's pixel ratio (moving the window to another screen, zooming the page).
  "Current view" exports are at the screen's resolution too.
- The board follows its own size, not only the window's: a container that
  grows or shrinks, or a board that starts hidden (in a tab or a dialog) and is
  shown later, now gets a canvas of the right size. The element is a block
  that fills its container's height, as the board always did: a `width` or
  `height` set on it applies, and so does `hidden`.
- Rectangles, circles, lines, arrows and pen and eraser strokes are built once
  and reused on every frame until they change, instead of being rebuilt on each
  pan or zoom. They now scale evenly with the zoom: their hand-drawn wobble no
  longer changes from one zoom level to the next. The size of texts and
  freehand strokes is likewise computed once and kept until they change,
  instead of on every frame and pointer move.
- Moving the pointer or panning with the wheel no longer re-renders the whole
  toolbar on every event.
- New `getViewSize()` and `getPixelRatio()` methods give the size of the board
  in CSS pixels and the canvas's device pixels per CSS pixel
  (**breaking:** `getCanvasElement().width` is now in device pixels).
