---
"@ludovicm67/simple-whiteboard": minor
---

Select several items at once, and move, resize, delete and arrange them together.

- With the selection tool, drag on an empty part of the board to draw a
  selection rectangle: every item entirely inside it gets selected. Hold
  `Shift` to add to the current selection.
- `Shift`+click adds an item to the selection, or takes it out again.
  `Ctrl`/`Cmd`+`A` selects every item.
- Several selected items are outlined together in one box. Drag any of them, or
  anywhere in the box, to move them all. Its eight handles resize the whole
  group; it keeps its proportions when it holds a circle or a text, or while
  `Shift` is held. Lines and arrows stretch along with the group: two flat
  lines selected together can be stretched apart (with the handles, the
  Height field or Alt and the arrow keys), while lines on one row cannot.
- `Backspace`/`Delete` removes every selected item, and the arrow keys nudge
  them all. Each counts as a single undo step.
- The options panel shows how many items are selected, with a Delete button
  and Arrange controls that move them together and keep their order.

New methods: `setSelectedItemIds()`, `getSelectedItemIds()`,
`getSelectedItems()`, `isItemSelected()`, `removeItemsByIds()`,
`arrangeItems()` and `batch()`, to run several changes as one undo step. Items
can implement `canResizeToBox()` to be resized as part of a group, and
`canStretchAlong(axis)` to say whether resizing their box changes their size
along an axis (a flat line has no height). Tools get a
`handleMouseDown(e)` hook, called with the event of a press of the main button
before `handleDrawingStart`.

`getSelectedItemId()` and `getSelectedItem()` now return `null` while several
items are selected.
