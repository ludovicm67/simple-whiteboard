---
"@ludovicm67/simple-whiteboard": minor
---

Keyboard and accessibility improvements:

- With a drawing tool, Enter on the board adds its shape in the middle of the view (text and sticky notes open for typing); so does Enter again on the chosen tool's toolbar button, which then moves the focus to the board, and Alt with the arrow keys resizes the selection (Shift for bigger steps). Both are announced to screen readers and are one undo step each.
- Custom tools can take part with the new `keyboardGesture(center)` hook: return the press and release points of the drag that draws the tool's item, or `null` (the default) to opt out.
- The colour swatches are a single tab stop, walked with the arrow keys, Home and End.
- The main menu and the zoom list behave as menus: Enter, Space or the arrow keys open them on an entry, the arrow keys, Home and End move between entries, Right and Left open and close a submenu, Escape closes them back on their button, and Tab moves on, closing them.
- Resize handles react within 24 pixels, and the rotation handle within 12, so they are easier to grab (WCAG 2.2 target size).
- Windows high-contrast (forced colours) mode shows the chosen tool, colour and zoom level.
- The swatch outline is more visible in both themes, the menus open without animation when reduced motion is asked for, and Escape hides the toolbar tooltip from anywhere.
