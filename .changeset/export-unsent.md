---
"@ludovicm67/simple-whiteboard": patch
---

`exportItems()` leaves out a text or sticky note that was opened but not typed into yet. Peers only hear of such an item once it holds something, so a board brought up to date with `exportItems()` (for example a tab that joins) could keep an empty box forever after the text was abandoned.
