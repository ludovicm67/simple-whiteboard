---
"@ludovicm67/simple-whiteboard": minor
---

Draw freehand from the keyboard. With the pen tool, `Enter` on the board (or on the pen's toolbar button once it is chosen) starts a stroke in the middle of the view, with its tip shown as a ring. The arrow keys draw: `Shift` takes bigger steps, two keys held together draw a diagonal, and the view pans when the tip reaches its edge. `Enter` or `Space` finishes the stroke as one undo step, `Escape` takes it back, and a click ends it. Screen readers are told how when a stroke starts. Custom tools that draw along a path can opt in with the new `keyboardStroke()` tool hook.
