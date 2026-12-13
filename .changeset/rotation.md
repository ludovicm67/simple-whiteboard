---
"@ludovicm67/simple-whiteboard": minor
---

Turn items, alone or together.

- A round handle above the selection turns it: a single item around its
  centre, several items around the middle of their group. `Shift` snaps to
  steps of 15°, and the angle is shown next to the pointer while turning. The
  context menu turns the selection by a quarter, either way, which is
  announced.
- Rectangles, circles, freehand strokes, texts, sticky notes and pictures keep
  their angle, in degrees clockwise, as `rotation` in their data (left out
  when they are not turned, so existing boards are unchanged). Lines and
  arrows turn by moving their ends, so a line or an arrow with a `rotation`
  of its own is refused.
- Turned items are drawn, hovered, picked, erased and exported by their
  turned shape, and the selection rectangle selects them once it holds the
  box around them as drawn. Their selection box turns with them, and resizing
  them keeps the opposite side in place. The text and sticky note editors
  turn with their item.
- A group holding a turned item keeps its proportions when resized, rather
  than skewing it.

New: `rotateItems(ids, degrees)` on the board; `getRotation()`,
`getBounds()` (the box around the item as drawn), `toLocal(x, y)` and
`rotateOperation(degrees, pivot)` on items. Custom items opt in with
`canRotate()`, keeping their angle with `rotationData()` and
`applyRotation()`; their geometry methods stay in their unrotated frame.
