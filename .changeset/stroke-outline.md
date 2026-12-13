---
"@ludovicm67/simple-whiteboard": patch
---

The check on freehand strokes that come from outside the board (an import, a
peer, a paste) now also looks at the shape the stroke fills. A stroke
zigzagging back and forth within a couple of units passed the check on its
points, yet the round corners added at each turn could make filling it take
seconds to minutes on every redraw. Strokes whose outline crosses a line more
than 4,000 times are now refused; real strokes stay far below that.

The Width and Height fields of the options panel, and `resizeSelectionTo()`,
now cap a size at 1,000,000 world units, the largest an item may be: a bigger
one made items that peers refused.
