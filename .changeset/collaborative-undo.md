---
"@ludovicm67/simple-whiteboard": minor
---

Make undo and redo per user, so they work alongside collaboration.

Undo now only reverts this board's own changes, item by item. Changes applied
from elsewhere (with `sendEvent = false`, `importItem`, `updateItem`,
`setItems` or `clear()`) are never undone, deleted, or folded into a local undo
step. Undoing a removal puts the item back between its former neighbours (for
peers too: undo sends the order after the item), and undoing a stacking-order
change only moves that item back. Undo steps also
store only the items they changed, rather than a copy of the whole board, which
saves a lot of memory on boards with pictures. An option set in the panel, or
text being typed, is its own undo step, available as soon as the change is
made, and is no longer undone together with the next delete, clear, arrange
or paste.

Breaking changes for collaboration layers:

- Undo and redo emit `add`, `update`, `partial-update`, `remove` and
  `reorder` events instead of a single whole-board `set` event, which is no
  longer emitted. Peers apply them like any other change.
- `update` events carry the exported item (as `add` events do) instead of the
  live item, which could not be sent over `postMessage`. `updateItem()` and
  `updateItemById()` accept an exported item; `updateItem(id, item)` refuses
  an item carrying another id.

Also:

- `importItems(items, { resetHistory: false })` keeps the undo history, for
  syncing with peers; by default it still starts a fresh one. The second
  argument also still accepts the `shouldThrow` boolean.
- Malformed items (without a string `id` and `type`, or an object `data`) are
  skipped instead of breaking the board, importing an id that already exists
  replaces that item instead of duplicating it, and replaced items are cleaned
  up (removing their text editor, for instance).
