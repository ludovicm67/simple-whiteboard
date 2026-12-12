---
"@ludovicm67/simple-whiteboard": patch
---

Fix a whiteboard that is removed from the page and added back (moved in the
page, or hidden and shown again by a tab panel or a router):

- It no longer goes blank and stops responding. Detaching it used to re-render
  the element empty, so it came back with a new canvas while it kept drawing on
  the old one, and stopped following its size and keyboard shortcuts.
- A drag cut short by removing the board is ended and recorded as one undo
  step, instead of staying open until the next one.
