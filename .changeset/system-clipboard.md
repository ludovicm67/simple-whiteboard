---
"@ludovicm67/simple-whiteboard": minor
---

Copy and paste go through the system clipboard. Items copied on one board can
be pasted into a board in another tab, or another browser. Pasting a picture
copied elsewhere adds it to the board, and pasting text adds a text item.
Pasting items that would be out of sight puts them in the middle of the view.
The context menu's Copy and Cut fill the system clipboard too, even where
`navigator.clipboard` is missing (pages served over plain HTTP), and its Paste
reads it, after asking for permission if the browser requires it. Something
copied in another app after copying on the board is what gets pasted.

New board methods: `pasteFromClipboard(at?)` and `canPasteFromClipboard()`.
Custom tools can take pasted content with the new `pasteFiles(files, at?)`
and `pasteText(text, at?)` hooks. The picture tool has a new
`insertPicture(file, at?)` method (through `getToolInstance("picture")`) that
adds a picture from a `File`, centred on a given point or in the view, as one
undo step.
