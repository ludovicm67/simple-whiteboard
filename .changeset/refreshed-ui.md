---
"@ludovicm67/simple-whiteboard": minor
---

Refresh the look of the whiteboard's panels:

- Every floating panel (toolbar, menu, options, footer) shares one frosted
  surface, with rounder corners and a softer, layered shadow.
- The toolbar groups related tools with dividers, and the active tool is
  filled with the accent colour. On a narrow board it starts after the menu
  button and fades at its edge to show it scrolls (a mouse wheel scrolls it
  sideways), and its keyboard hint wraps instead of being cut off. Narrow
  layouts now follow the board's own width rather than the window's, and
  there the menu's Export and Language lists open inside the menu instead of
  off the board's edge.
- In the options panel: section labels, round colour swatches (the selected
  one ringed, with a check mark in black or white depending on the colour, so
  it does not look like the focus ring), a slim slider, the Arrange buttons as one segmented
  control, and a quieter Delete button with a trash icon, the same in every
  tool.
- Undo/redo and zoom sit in a floating footer like the other panels, instead
  of being stuck to the corner.
- The menu, the zoom list and the confirmation dialog follow the same style,
  and animations are skipped when the system asks for reduced motion.

New theme tokens: `--sw-accent-contrast`, `--sw-hover`, `--sw-pressed`,
`--sw-danger` and `--sw-danger-soft`. The default `--sw-radius` and
`--sw-radius-sm` are now `12px` and `8px` (they were `10px` and `6px`: set
them on the element to keep the old corners).
