---
"@ludovicm67/simple-whiteboard": minor
---

Fix pictures:

- Pictures start loading as soon as they are added, not when first drawn, so
  pictures outside the view are no longer missing from "full view" and region
  exports: `downloadFullViewAsPng()` and `downloadRegionAsPng()` now wait for
  them, and return a promise.
- A picture that cannot be loaded is shown as a placeholder (so it can still be
  selected and deleted) and is requested once, instead of on every frame.
- Picture sources are limited to images: anything else, such as
  `javascript:` or `data:text/html`, is never loaded (see the picture sources
  entry for which URLs are accepted).
- Inserting a picture adds it in one undo step, once the file has been decoded:
  cancelling, or picking a file that is not an image, no longer leaves an empty
  item behind. Pictures are centred in the visible part of the board whatever
  the zoom, scaled to fit both the maximum width and height, and JPEG photos
  stay JPEG instead of being turned into much larger PNGs.
- An export that the browser refuses (a tainted canvas) logs a clear error
  instead of throwing.

Custom items can now implement `whenReady()` to make exports wait for their own
asynchronous resources, and call the drawing context's optional
`requestRedraw()` once those are available.
