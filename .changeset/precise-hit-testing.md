---
"@ludovicm67/simple-whiteboard": minor
---

Pick items by their shape, not their bounding box.

- Lines, arrows and freehand strokes are only hovered and selected near the
  stroke itself (within a few pixels at any zoom level), not anywhere in their
  mostly empty box. Circles are picked inside the circle, not in the corners
  of the square around it, and the eraser on circles follows the same rule.
- The selected item can still be dragged from anywhere inside its selection
  box, so a thin selected line stays easy to grab.
- Hover follows the pointer once per frame, instead of every 150 ms.
- New `isHitAt(x, y, tolerance)` on items, for custom items to override.
  By default it matches `isHitByEraser`.
