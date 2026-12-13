---
"@ludovicm67/simple-whiteboard": patch
---

More robustness fixes before the release:

- Pictures only load PNG, JPEG, GIF and WebP `data:` URLs whose size, read
  from the file's first bytes, is at most 50 million pixels (16,384 pixels a
  side). Anything larger, or an SVG image, is shown as a placeholder, so a
  shared picture cannot take the page down while it is decoded. A `blob:`
  picture is checked the same way once loaded, before it is drawn, and so is
  a file inserted with the picture tool (which stores PNG or JPEG).
- The size of texts and freehand strokes is computed once and kept until they
  change, instead of on every frame and pointer move.
- Resizing a text from one side keeps the other side in place, instead of
  shifting it by the padding around the text.
