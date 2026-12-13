---
"@ludovicm67/simple-whiteboard": patch
---

Make undo safe alongside collaborators, and large boards quicker.

- Undo and redo only put back the fields this user changed, and only where
  they still hold what this user set: undoing a move keeps the words a peer
  typed meanwhile, and the change goes out as a `partial-update`.
- An `update`, `importItem()` or undo of an item of the same type changes the
  item in place: a text being edited keeps its editor open, and a picture no
  longer flashes its placeholder or reloads.
- A new text is only sent to peers once it holds a character: one left empty
  never reaches them.
- Selecting, dragging, deleting and undoing thousands of items at once no
  longer takes seconds, off-screen selected items are no longer drawn, and a
  change from a peer no longer reads the whole board. Undo steps share the state of items
  that did not change, so a picture moved many times is not copied for each
  move.
- Reordering and clearing inside `batch()` or a drag are part of that undo
  step. Clearing an empty board records nothing and emits nothing.
- Undo, redo, paste and duplicate are ignored in the middle of a drag; a paste
  arriving then waits for the drag to end. Empty texts are not pasted.
- `resetWhiteboard()` now behaves like `clear()`, which the history takes
  into account, so undo no longer brings back what it removed.
- The docs explain which concurrent changes converge between boards, and how
  to keep boards exactly in step.
