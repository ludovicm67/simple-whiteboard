---
"@ludovicm67/simple-whiteboard": minor
---

Check items that come from outside the board before using them:

- Each built-in tool now describes its items' data. An item imported or
  received from a peer (`importItem`, `importItems`, `updateItem`) whose data
  does not fit is skipped with a console error naming the item and the field
  (or throws, with `shouldThrow`): for example a coordinate that is a string or
  not finite, a pen stroke that is not a list of points, text that is not a
  string, or a shape so large (beyond ±1,000,000 units) that drawing it would
  freeze the page. A pen or eraser stroke without points is refused too (it
  broke pasting and exporting), and the pointer, move and clear tools refuse
  items of their type, which only made invisible items that could not be
  selected.
- A freehand stroke is also checked by the shape it fills: one zigzagging
  back and forth within a couple of units passed the check on its points, yet
  the round corners added at each turn could make filling it take seconds to
  minutes on every redraw. Strokes whose outline crosses a line more than
  4,000 times are refused; real strokes stay far below that.
- A partial update applied silently (`partialItemUpdateById(id, updates,
  false)`, the way a peer's change is applied) is refused the same way when it
  would leave the item invalid.
- Custom tools can describe their own items by overriding
  `validateData(data)`, which returns what is wrong or `null`. Tools that do
  not override it accept anything, as before.

Everything the built-in tools create passes these checks: the text and
sticky-note editors, for example, hold at most 100,000 characters, like an
item. Styling fields that items saved by earlier versions may lack (such as a
text colour) stay optional.
