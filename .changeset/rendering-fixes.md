---
"@ludovicm67/simple-whiteboard": patch
---

Fix texts, sticky notes and freehand strokes:

- A sticky note holding a very long paragraph no longer freezes the page: its
  text is wrapped once, measuring each word once, rather than on every frame.
- A pen or eraser stroke with very many points no longer breaks hovering and
  exporting in Safari.
- Text is measured again once a web font has loaded.
- Exports include a text or sticky note that is being edited.
