---
"@ludovicm67/simple-whiteboard": minor
---

Everything that takes a drag can now be done without one, and what the
keyboard reaches stays in view:

- The options panel shows the width and height of the selection, to type or
  step through: resizing without dragging a handle. `getSelectionSize()` and
  `resizeSelectionTo(width, height)` do the same from code.
- A click with the rectangle, circle, line or arrow tool adds the shape at
  the size it gets from the keyboard, rather than an empty one.
- A click with the move tool brings that point to the middle of the view, and
  the zoom list starts with "Fit to content", which shows every item
  (`fitToContent()`).
- An area to export can be picked with two clicks, one per corner. Choosing
  "Selected area" in the menu moves the focus to the board, where Enter
  exports the selection or the view.
- An item selected, moved, resized or duplicated from the keyboard is brought
  into view, clear of the panels, and so is a text or sticky note being
  edited. A shape drawn from the keyboard goes in the middle of the part of
  the view the panels leave uncovered. `scrollItemsIntoView(ids)` and
  `getClearViewRect()` are available to custom tools.
- On a narrow board, the options panel takes at most 40% of the height, and
  scrolls.
- Announcements name items by what they are ("Drawing deleted", "Picture
  added"), with new `item-<type>` translations and
  `I18nContext.itemLabel(type)`; a custom tool without one keeps its tool's
  name. Where a language makes words agree with the item, the messages are
  worded so they always do ("Élément ajouté : Flèche").
- Turning the selection from the context menu is announced.
