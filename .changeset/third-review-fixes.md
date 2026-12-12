---
"@ludovicm67/simple-whiteboard": patch
---

Fix issues found in a third pre-release review:

- A sticky note holding a very long paragraph no longer freezes the page: its
  text is wrapped once, measuring each word once, rather than on every frame.
- A pen or eraser stroke without points is refused (it broke pasting and
  exporting), and a stroke with very many points no longer breaks hovering
  and exporting in Safari.
- Undoing the deletion of an item below others puts it back below them for
  peers too: undo now sends the order after the item.
- An option set in the panel, or text being typed, is its own undo step, and
  is no longer undone together with the next delete, clear, arrange or paste.
  Undo is available as soon as such a change is made.
- `updateItem(id, item)` refuses an item carrying another id.
- Copy, cut and paste shortcuts do nothing while the context menu or the
  confirmation dialog is open.
- Pasting or duplicating items of a custom tool without `validateData` no
  longer fails.
- The text and sticky-note editors hold at most 100,000 characters, like an
  item.
