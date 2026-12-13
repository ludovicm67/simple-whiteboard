---
"@ludovicm67/simple-whiteboard": minor
---

A touch that turns into a pinch no longer draws. When a second finger touches
the board, what the first one started is taken back, whatever the tool: a
shape tool no longer adds a shape (and a hidden empty one), the pen no longer
leaves a dot, a sticky note or text no longer stays, the eraser no longer
erases, and the move tool no longer jumps when the fingers are lifted. The
tool the touch started with is chosen again.

Tools get a new `handleDrawingCancel()` hook, called instead of
`handleDrawingEnd()` in that case; by default it ends the drawing.
