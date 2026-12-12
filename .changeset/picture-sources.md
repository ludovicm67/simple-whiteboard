---
"@ludovicm67/simple-whiteboard": minor
---

Pictures only load image `data:` URLs and `blob:` URLs, which is what the
picture tool itself stores. A picture item whose `src` is a remote or relative
URL (from an import, a paste or a peer) is shown as a placeholder instead of
loaded. Otherwise any shared item could make every viewer's browser send
requests to a server of its choosing, leaking who views the board, or reach
the host site with the viewer's cookies.
