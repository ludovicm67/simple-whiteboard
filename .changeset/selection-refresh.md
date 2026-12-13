---
"@ludovicm67/simple-whiteboard": minor
---

A cleaner selection, with handles on every side.

- The selection is a thin accent box, without the heavy halo. Hover shows a
  fainter version of it.
- Rectangles, circles, sticky notes, pictures, freehand strokes and text get
  eight resize handles: four corners and four sides. A side can be dragged
  anywhere along it, and the cursor shows which way it resizes. Before, an
  item had one or two handles, depending on its kind.
- Text can now be resized: its font size follows the box, and resizing it
  from one side keeps the other side in place. Circles stay round, and
  holding Shift keeps the proportions of any item. A resized item never flips
  over or shrinks to nothing.
- Lines and arrows are outlined by a soft band along them, with a round
  handle on each end, instead of a mostly empty box.
- For custom items: `isResizable()`, then `resizesAsBox()`,
  `resizeToBox(box)`, `keepsAspectRatio()` and `getSelectionPath()` opt into
  the same behaviour.
  Items that don't opt in keep their own handles.
