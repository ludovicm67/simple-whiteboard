---
"@ludovicm67/simple-whiteboard": patch
---

The Curve slider of a line or an arrow keeps all its bends. It used to replace them with a single one. It now bends the line more or less while keeping its shape: every bend moves away from (or toward) the straight line between the ends in proportion. At 0 they lie flat on that line, and going back brings the same shape back while the slider keeps the focus. Bends that are all flat are lifted into an arc.
