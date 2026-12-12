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
  freeze the page.
- A partial update applied silently (`partialItemUpdateById(id, updates,
  false)`, the way a peer's change is applied) is refused the same way when it
  would leave the item invalid.
- Custom tools can describe their own items by overriding
  `validateData(data)`, which returns what is wrong or `null`. Tools that do
  not override it accept anything, as before.

Everything the built-in tools create passes these checks. Styling fields that
items saved by earlier versions may lack (such as a text colour) stay optional.
