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
- Accessibility:
  - The canvas is exposed as an application ("whiteboard"), so screen
    readers pass the board's keys through.
  - Undo, redo, changes to the stacking order, the panel's Delete and
    clearing the board are announced.
  - The panel's Delete leaves the focus on the board. The Arrange, Undo and
    Redo buttons keep the focus when they run out of moves.
  - Closing the menu or the zoom list from inside gives the focus back to
    its button.
  - The zoom button's name includes the zoom level.
  - The Clear button is no longer announced as a toggle.
  - Colour names, the menu button and the text tool's hint are translated.
  - Language names in the picker carry their own language.
- New: `announce(message)` on the board says something through its live
  region, and tools can return `true` from `isAction()` for a button that runs
  a one-off action rather than switching to a mode.
