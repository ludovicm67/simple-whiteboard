---
"@ludovicm67/simple-whiteboard": patch
---

What a board makes stays within the limits other boards accept, and no single
item can freeze a tab:

- Shapes accept tighter Rough.js options: `roughness` up to 3, `bowing` from
  -2 to 2, `maxRandomnessOffset` up to 5 and `fillWeight` up to 10 (the
  defaults sit well inside). Fill lines no longer overlap, and thick or
  cross-hatched fills of a huge shape are drawn with fewer lines.
- A freehand stroke whose outline would have more than 250,000 points is
  refused, before it takes seconds to check and draw.
- Moving with the arrow keys, resizing, duplicating, pasting and turning
  several items stop at the edge of the world (±1,000,000 units), so the
  result is never refused by other boards.
- A pen stroke that would get too many points, or zigzag more than a stroke
  may, ends and goes on as a new one. While drawing, it tells other boards
  about its new points at most once a frame, rather than on every move.
- A picture whose data would pass 20 MB is stored as WebP (or PNG where the
  browser cannot write WebP), smaller if need be, rather than being refused
  by other boards.
- A board holds at most 10,000 items: further items are skipped, with a
  console warning, and drawing on a full board says so. `importItems()` and
  `setItems()` refuse a longer list as a whole.
- A `blob:` picture is only shown when it holds a PNG, JPEG, GIF or WebP
  image, like `data:` pictures.
- `addItem()` with the id of an item already on the board replaces it (and
  emits `update`), and `setItems()` keeps the last of several items with the
  same id, instead of keeping duplicates.
- `export()`, `exportItems()` and the events carry copies of the items'
  points and options: changing them no longer changes the board.
- `partialItemUpdateById(id, null)`, `updateItem(id, null)`,
  `applyItemsOrder(undefined)`, `importItems(null)` and the like are ignored
  instead of throwing, and pasted text whose items have no data object is not
  taken for copied items.
