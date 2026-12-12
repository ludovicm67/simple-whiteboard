---
"@ludovicm67/simple-whiteboard": minor
---

Add a dark theme, and make the panels a little glassier.

- New `theme` attribute: `light` (the default), `dark`, or `auto` to follow
  the system preference. `isDarkTheme()` tells which one is in use.
- On the dark theme the panels, menus, dialog and colour swatches use a dark
  set of tokens. The drawings are shown with their lightness inverted, keeping
  their hue (black ink turns light grey). Pictures and sticky notes are shown
  as they are. The items keep their own colours: exports, including "current
  view", stay light, and each viewer of a shared board sees their own theme.
- The panels blur more of the board behind them, with a light top edge.
- New tokens: `--sw-text-disabled`, `--sw-danger-contrast`, `--sw-tooltip`,
  `--sw-tooltip-text`, `--sw-swatch-outline`, `--sw-checker`, `--sw-dots`,
  `--sw-backdrop`, `--sw-glass` and `--sw-highlight`.
- Custom items follow the theme by passing the colours they draw with
  through the drawing context's `color()`, when it is set
  (`context.color?.(color) ?? color`).
- A `--sw-*` token set on the element applies to both themes; to change only
  the dark one, set it on `simple-whiteboard[theme="dark"]`.
- Fix: overriding a `--sw-*` token on the element now also reaches the menu
  and the zoom list, which used to keep their own copies of the defaults.
