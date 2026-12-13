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
- **Breaking:** pictures only load `data:` URLs of PNG, JPEG, GIF and WebP
  images (which is what the picture tool itself stores) and `blob:` URLs.
  Anything else is shown as a placeholder instead: a remote `https:` picture
  (which 0.7.1 loaded), a relative URL, `javascript:` or `data:text/html`, or
  a source starting with an invisible character (such as U+FEFF). Otherwise
  any shared item could make every viewer's browser send requests to a server
  of its choosing, leaking who views the board, or reach the host site with
  the viewer's cookies. Data URLs with line breaks in their base64, the
  `image/jpg` type or parameters such as `;name=` are accepted.
- A `data:` picture only loads when its size, read from the file's first
  bytes, is at most 50 million pixels (16,384 pixels a side). Anything larger,
  or an SVG image, is shown as a placeholder, so a shared picture cannot take
  the page down while it is decoded. A `blob:` picture is checked the same way
  once loaded, before it is drawn, and so is a file inserted with the picture
  tool (which stores PNG or JPEG): one too large to decode safely is refused.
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
