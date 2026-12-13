---
"@ludovicm67/simple-whiteboard": minor
---

Better TypeScript declarations:

- They now resolve with `moduleResolution` set to `node16` or `nodenext`, as
  well as `bundler`: the package's types used to come out as `any` there.
- `addEventListener` knows the board's events and the type of each `detail`
  (`ready`, `tool-registered`, `tool-updated`, `items-updated` and
  `history-changed`).
- More types are exported from the package root: `Theme`,
  `CanvasPngExportOptions`, `ConfirmOptions`, `I18nContext`, `ViewRect`,
  `ItemInput`, `PictureTool`, `ItemsUpdatedDetail` and
  `SimpleWhiteboardEventMap`. `getToolInstance("picture")` is typed as the
  picture tool, so `insertPicture(file)` type-checks.
- `getSelectionSize()` is typed with the `x` and `y` it already returned.
- Members the board only uses internally (its event handlers, rendering
  helpers, hover state and `resetWhiteboard()`) are left out of the
  declarations. `isInteracting()`, `isRestoringHistory()` and
  `resetHistoryBaseline()` are now documented.
