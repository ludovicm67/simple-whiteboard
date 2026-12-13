---
"@ludovicm67/simple-whiteboard": minor
---

Make shared boards safer to draw, and fix several editing issues:

- A filled rectangle or circle is drawn with at most 2,000 hachure lines, and
  fill styles whose cost grows with the shape's area (dots, dashes, zigzags)
  are drawn as hachure. A single shared shape with a tiny `hachureGap` could
  otherwise freeze or crash every viewer's tab.
- Items keep only the data they know. Rectangles, circles, lines and arrows
  keep only the Rough.js options the board checks. Pen, eraser and text items
  keep only their own options, and pen and eraser points only their
  coordinates. Unknown keys are no longer kept, exported and sent on. A tiny
  line dash no longer stalls Safari, and options that make Rough.js throw no
  longer skew everything drawn after them.
- A sticky note, pen stroke, eraser stroke or text without colours (from an
  import or a peer) gets the tool's default colours, instead of breaking the
  options panel.
- Delete and Backspace remove texts and sticky notes too, like the context
  menu's Delete, except while their editor is open.
- The text and sticky-note editors take the focus once, when editing starts,
  instead of pulling it back at every redraw. Escape ends editing and gives
  the focus back to the board, with the item still selected (unless it is a
  text left empty, which is removed).
- A picture that finishes loading during a drag waits for the drag to end,
  instead of joining its undo step and switching tools.
- A cancelled touch (a system gesture, palm rejection) ends the gesture.

Breaking: rectangles, circles, lines and arrows now keep only the Rough.js
options the board checks: colours, stroke width, fill style and weight,
roughness, bowing, hachure, curve, dash and zigzag settings,
`maxRandomnessOffset`, `simplification`, `seed`, `preserveVertices` and the
`disableMultiStroke` flags. Other options set from code or by a peer (such as
`strokeLineDash`), which used to be kept, are dropped when the item is
created or updated, so they are no longer drawn, exported or sent on.
