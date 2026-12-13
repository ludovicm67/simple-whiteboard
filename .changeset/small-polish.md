---
"@ludovicm67/simple-whiteboard": patch
---

Small polish before 0.8.0:

- A text left empty is removed when its editing ends (Escape, another tool,
  another item selected), for collaborators too, and adding it is taken out
  of the undo history: undo no longer brings back an invisible empty text.
  New `discardItem(id)` method for the same purpose.
- A mouse wheel over a toolbar that does not fit scrolls it sideways.
- The chosen colour swatch carries a check mark, in black or white
  depending on the colour, so it no longer looks like the focus ring.
