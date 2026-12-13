---
"@ludovicm67/simple-whiteboard": minor
---

Drawing, editing and exporting fixes.

Text and sticky-note editors:

- The editor is created when editing starts and removed when it stops, rather
  than one hidden editor for every text and note on the board. It takes the
  focus at once, so keys typed straight after the click are not lost.
- The text editor follows the zoom and the font size, and both editors are
  labelled in the board's current language.
- Tab ends a note's editing and moves on, as it already did for a text.
  Resizing a text or note while editing it keeps the focus in its editor.
- A turned text stays in place while it is typed into.

Drawing:

- On a right-to-left page, texts are drawn in their own box, left to right;
  the editors follow the direction of what is typed.
- Sticky notes wrap Chinese, Japanese and Korean text, and words wider than
  the note, as their editor does, and keep the spaces a paragraph starts with.
- A note with the default text colour gets light text on a dark custom paper,
  and a paper colour that cannot be read is drawn with the default paper,
  rather than black.
- A rectangle or circle smaller than its stroke no longer grows past its box:
  it shows as a solid block (or disc) of the stroke's colour that fills it.
- The box of a pen or eraser stroke holds all of its ink, so the stroke is not
  cut off at the edge of the view or of an exported area, and is picked
  wherever its ink is.
- The barbs of a thick arrow can be picked.
- A shape dragged back to where it started is not added.
- In Windows high-contrast mode, the drawings follow the system's light or dark
  background, so they stay visible on it.

Exports:

- `downloadCurrentCanvasAsPng()` now returns a promise. It leaves out the
  selection, hover and tool overlays, draws the items in their own colours
  whatever the theme, and waits for pictures still loading.
- `downloadRegionAsPng()` downloads nothing for a region without a finite,
  positive size.
- The size limit of an export (4096 pixels on its longest side) includes the
  padding around the full view.
- Images are encoded off the main thread (`toBlob`), a background colour that
  cannot be read gives a white background rather than a black one, and the
  dots follow the `--sw-dots` token of a light board.

Pictures:

- Dragging a corner of a picture keeps its proportions; Shift frees them. Custom
  items can do the same by returning `true` from
  `keepsAspectRatioUnlessShift()`.
- An inserted picture lands clear of the panels, and a tiny picture is shown at
  least 64 units on its longest side. An `image/jpg` file stays a JPEG.
- `partialUpdate({ src: null })` on a picture item takes its picture away.
