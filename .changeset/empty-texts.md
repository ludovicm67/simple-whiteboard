---
"@ludovicm67/simple-whiteboard": minor
---

A text left empty no longer lingers or comes back:

- It is removed when its editing ends (Escape, Tab out of its editor, a click
  elsewhere, another tool, another item selected), for collaborators too, and
  the removal is announced. Ending a text's editing records what was typed as
  an undo step.
- Undo and redo never bring back an empty text, and dropping it no longer
  splits the undo step of a drag that ended its editing. Adding a text and
  typing in it are one step, and undo after emptying a text brings back what
  it said.

New: `discardItem(id)` on the board removes an item that turned out unwanted
the same way, and tools say which of their items are blank with the
`isBlankData(data)` hook, which `discardItem()` follows.
