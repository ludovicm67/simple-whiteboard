---
"@ludovicm67/simple-whiteboard": patch
---

Fix freehand strokes that could not be resized back up once squeezed to their
minimum width or height. The stroke was flattened onto a single line, which
lost its shape; it now keeps a sliver of its shape, so it grows back as it was.
