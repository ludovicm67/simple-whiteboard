---
"@ludovicm67/simple-whiteboard": minor
---

Copy and paste go through the system clipboard. Items copied on one board can
be pasted into a board in another tab, or another browser. Pasting a picture
copied elsewhere adds it to the board, and pasting text adds a text item.
Pasting items that would be out of sight puts them in the middle of the view.
The context menu's Paste also reads the system clipboard, after asking for
permission if the browser requires it.

New board methods: `pasteFromClipboard(at?)` and `canPasteFromClipboard()`.
Custom tools can take pasted content with the new `pasteFiles(files, at?)`
and `pasteText(text, at?)` hooks. The picture tool's `insertPicture(file, at?)`
(through `getToolInstance("picture")`) can now centre the picture on a given
point.
