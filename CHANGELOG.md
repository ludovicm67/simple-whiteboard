# @ludovicm67/simple-whiteboard

## 0.8.0

### Minor Changes

- 9ef8e39: Add an `exports` map to the package. Its entry points are now the package
  root, `./standalone` (see below) and `package.json`: imports reaching into
  `dist/` files no longer resolve. The types that custom tools and items use in their signatures
  (`DrawingContext`, `BoundingRect`, `Point`, `ResizeHandle`, `RoughCanvas`,
  `RoughCanvasOptions` and `CoordsContext`) are now exported from the package
  root, so they no longer need a deep import.
  
  The bundle is also about 33 kB smaller (before compression): the 14 regional
  locales that were exact copies of their base language (`fr-FR`, `en-US`,
  `pt-BR`, …) are no longer bundled, and i18next falls back to the base language
  for them. All 24 locale codes are still supported.
- 4d8affb: Make undo and redo per user, so they work alongside collaboration.
  
  Undo now only reverts this board's own changes, item by item. Changes applied
  from elsewhere (with `sendEvent = false`, `importItem`, `updateItem`,
  `setItems` or `clear()`) are never undone, deleted, or folded into a local undo
  step. Undoing a removal puts the item back between its former neighbours, and
  undoing a stacking-order change only moves that item back. Undo steps also
  store only the items they changed, rather than a copy of the whole board, which
  saves a lot of memory on boards with pictures.
  
  Breaking changes for collaboration layers:
  
  - Undo and redo emit `add`, `update`, `remove` and `reorder` events instead of
    a single whole-board `set` event, which is no longer emitted. Peers apply them
    like any other change.
  - `update` events carry the exported item (as `add` events do) instead of the
    live item, which could not be sent over `postMessage`. `updateItem()` and
    `updateItemById()` accept an exported item.
  
  Also:
  
  - `importItems(items, { resetHistory: false })` keeps the undo history, for
    syncing with peers; by default it still starts a fresh one. The second
    argument also still accepts the `shouldThrow` boolean.
  - Malformed items (without a string `id` and `type`, or an object `data`) are
    skipped instead of breaking the board, importing an id that already exists
    replaces that item instead of duplicating it, and replaced items are cleaned
    up (removing their text editor, for instance).
- 715e5fc: A right-click menu, clipboard and stacking-order shortcuts.
  
  - Right-clicking an item selects it and opens a menu to edit its text, cut,
    copy, paste, duplicate, arrange or delete it. Inside a multiple selection,
    the menu acts on all the selected items. On the empty board, it offers
    Paste (where it was opened) and Select all. The context menu key and
    `Shift`+`F10` open it from the keyboard, and it is navigated with the arrow
    keys. Its actions are announced to screen readers like their shortcuts,
    and keys pressed in it stay in it.
  - New shortcuts: `Ctrl`/`Cmd`+`C`, `X`, `V` and `D` copy, cut, paste and
    duplicate the selection; `Ctrl`/`Cmd`+`]` and `[` bring it forward or send
    it backward, all the way with `Shift`. Copied items can be pasted into
    another board (see the system clipboard entry for other tabs).
  - Double-clicking a text or a sticky note edits it.
  - The right mouse button no longer draws with the drawing tools.
  
  New methods: `copySelection()`, `cutSelection()`, `canPaste()`, `paste(at?)`,
  `duplicateSelection()`, `canEditItem(id)`, `editItem(id)` and
  `getItemAt(x, y)`. Tools can implement `canEditItem(item)` and
  `editItem(item)` to make their items editable from the menu and with a
  double-click.
- 4f85904: Add a dark theme, and make the panels a little glassier.
  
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
  - Fix: overriding a `--sw-*` token on the element now also reaches the menu
    and the zoom list, which used to keep their own copies of the defaults.
- 75e64ba: Stop bundling the dependencies into the package's main file:
  
  - `dist/index.js` now imports Lit, i18next, Rough.js, perfect-freehand, Lucide
    and uuid instead of carrying its own copy of each. Your bundler installs and
    dedupes them like any other dependency: an app that already uses Lit loads it
    only once (and gets Lit's development build while developing). The main file
    is about 55 kB gzipped instead of 86 kB, before your bundler adds the
    dependencies you don't already have.
  - A new `dist/standalone.js` keeps everything in one minified file, for pages
    without a bundler that load the component from a CDN with
    `<script type="module">`. It is also exported as
    `@ludovicm67/simple-whiteboard/standalone`.
  
  If you load `dist/index.js` directly in the browser (from a CDN, without a
  bundler or an import map), switch to `dist/standalone.js`.
- 90485a3: Check items that come from outside the board before using them:
  
  - Each built-in tool now describes its items' data. An item imported or
    received from a peer (`importItem`, `importItems`, `updateItem`) whose data
    does not fit is skipped with a console error naming the item and the field
    (or throws, with `shouldThrow`): for example a coordinate that is a string or
    not finite, a pen stroke that is not a list of points, text that is not a
    string, or a shape so large (beyond ±1,000,000 units) that drawing it would
    freeze the page.
  - A partial update applied silently (`partialItemUpdateById(id, updates,
    false)`, the way a peer's change is applied) is refused the same way when it
    would leave the item invalid.
  - Custom tools can describe their own items by overriding
    `validateData(data)`, which returns what is wrong or `null`. Tools that do
    not override it accept anything, as before.
  
  Everything the built-in tools create passes these checks. Styling fields that
  items saved by earlier versions may lack (such as a text colour) stay optional.
- d4b3164: More colours in the tool options:
  
  - Every palette gains a violet preset: violet for strokes and text, lavender
    for fills and sticky notes.
  - Each palette ends with a custom colour picker. While the colour in use is
    not one of the presets, the picker shows that colour, ringed like a chosen
    swatch.
  - The swatches are slightly smaller and the options panel slightly wider, so
    each palette fits on one line.
- 1b25dba: Select several items at once, and move, resize, delete and arrange them together.
  
  - With the selection tool, drag on an empty part of the board to draw a
    selection rectangle: every item entirely inside it gets selected. Hold
    `Shift` to add to the current selection.
  - `Shift`+click adds an item to the selection, or takes it out again.
    `Ctrl`/`Cmd`+`A` selects every item.
  - Several selected items are outlined together in one box. Drag any of them, or
    anywhere in the box, to move them all. Its eight handles resize the whole
    group; it keeps its proportions when it holds a circle or a text, or while
    `Shift` is held. Lines and arrows stretch along with the group.
  - `Backspace`/`Delete` removes every selected item, and the arrow keys nudge
    them all. Each counts as a single undo step.
  - The options panel shows how many items are selected, with a Delete button
    and Arrange controls that move them together and keep their order.
  
  New methods: `setSelectedItemIds()`, `getSelectedItemIds()`,
  `getSelectedItems()`, `isItemSelected()`, `removeItemsByIds()`,
  `arrangeItems()` and `batch()`, to run several changes as one undo step. Items
  can implement `canResizeToBox()` to be resized as part of a group. Tools get a
  `handleMouseDown(e)` hook, called with the event before `handleDrawingStart`.
  
  `getSelectedItemId()` and `getSelectedItem()` now return `null` while several
  items are selected.
- fe81272: Fix pictures:
  
  - Pictures start loading as soon as they are added, not when first drawn, so
    pictures outside the view are no longer missing from "full view" and region
    exports: `downloadFullViewAsPng()` and `downloadRegionAsPng()` now wait for
    them, and return a promise.
  - A picture that cannot be loaded is shown as a placeholder (so it can still be
    selected and deleted) and is requested once, instead of on every frame.
  - Pictures only load image `data:` URLs and `blob:` URLs, which is what the
    picture tool itself stores. Anything else is shown as a placeholder instead:
    a remote `https:` picture (which 0.7.1 loaded), a relative URL,
    `javascript:` or `data:text/html`. Otherwise any shared item could make
    every viewer's browser send requests to a server of its choosing, leaking
    who views the board, or reach the host site with the viewer's cookies.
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
- aed99cf: Pick items by their shape, not their bounding box.
  
  - Lines, arrows and freehand strokes are only hovered and selected near the
    stroke itself (within a few pixels at any zoom level), not anywhere in their
    mostly empty box. Circles are picked inside the circle, not in the corners
    of the square around it, and the eraser on circles follows the same rule.
  - The selected item can still be dragged from anywhere inside its selection
    box, so a thin selected line stays easy to grab.
  - Hover follows the pointer once per frame, instead of every 150 ms.
  - New `isHitAt(x, y, tolerance)` on items, for custom items to override.
    By default it matches `isHitByEraser`.
- 6649e56: Fix several interaction bugs:
  
  - Keyboard shortcuts (undo/redo, Delete/Backspace, Escape) now only apply while
    focus is inside the whiteboard, so they no longer take over the host page's
    own shortcuts, and several boards on one page stay independent. Starting an
    area export moves focus to the canvas, so Escape still cancels it.
  - Deleting the selected item with Backspace no longer navigates back in Safari.
  - Releasing the mouse or a stylus over the toolbar, the options panel or
    outside the board now ends the drag instead of leaving it stuck.
  - Panning with the move tool is no longer lost when the window is resized.
  - An item that fails to draw no longer stops the rest of the board from being
    drawn (or exported); its error is logged once.
  - An undo or redo that fails part-way no longer stops the history from
    recording.
  - Removing a whiteboard no longer removes other `languageChanged` listeners from
    a shared i18next instance.
- 2a6eddf: Refresh the look of the whiteboard's panels:
  
  - Every floating panel (toolbar, menu, options, footer) shares one frosted
    surface, with rounder corners and a softer, layered shadow.
  - The toolbar groups related tools with dividers, and the active tool is
    filled with the accent colour. On a narrow board it starts after the menu
    button and fades at its edge to show it scrolls; narrow layouts now follow
    the board's own width rather than the window's.
  - In the options panel: section labels, round colour swatches with a ring
    around the selected one, a slim slider, the Arrange buttons as one segmented
    control, and a quieter Delete button with a trash icon, the same in every
    tool.
  - Undo/redo and zoom sit in a floating footer like the other panels, instead
    of being stuck to the corner.
  - The menu, the zoom list and the confirmation dialog follow the same style,
    and animations are skipped when the system asks for reduced motion.
  
  New theme tokens: `--sw-accent-contrast`, `--sw-hover`, `--sw-pressed`,
  `--sw-danger` and `--sw-danger-soft`. The default `--sw-radius` and
  `--sw-radius-sm` are now `12px` and `8px`.
- badf91d: Turn items, alone or together.
  
  - A round handle above the selection turns it: a single item around its
    centre, several items around the middle of their group. `Shift` snaps to
    steps of 15°, and the angle is shown next to the pointer while turning. The
    context menu turns the selection by a quarter, either way.
  - Rectangles, circles, freehand strokes, texts, sticky notes and pictures keep
    their angle, in degrees clockwise, as `rotation` in their data (left out
    when they are not turned, so existing boards are unchanged). Lines and
    arrows turn by moving their ends, so a line or an arrow with a `rotation`
    of its own is refused.
  - Turned items are drawn, hovered, picked, erased, selected with the
    rectangle and exported by their turned shape. Their selection box turns
    with them, and resizing them keeps the opposite side in place. The text and
    sticky note editors turn with their item.
  - A group holding a turned item keeps its proportions when resized, rather
    than skewing it.
  
  New: `rotateItems(ids, degrees)` on the board; `getRotation()`,
  `getBounds()` (the box around the item as drawn), `toLocal(x, y)` and
  `rotateOperation(degrees, pivot)` on items. Custom items opt in with
  `canRotate()`, keeping their angle with `rotationData()` and
  `applyRotation()`; their geometry methods stay in their unrotated frame.
- 0f0613e: A cleaner selection, with handles on every side.
  
  - The selection is a thin accent box, without the heavy halo. Hover shows a
    fainter version of it.
  - Rectangles, circles, sticky notes, pictures, freehand strokes and text get
    eight resize handles: four corners and four sides. A side can be dragged
    anywhere along it, and the cursor shows which way it resizes. Before, an
    item had one or two handles, depending on its kind.
  - Text can now be resized: its font size follows the box. Circles stay round,
    and holding Shift keeps the proportions of any item. A resized item never
    flips over or shrinks to nothing.
  - Lines and arrows are outlined by a soft band along them, with a round
    handle on each end, instead of a mostly empty box.
  - For custom items: `resizesAsBox()`, `resizeToBox(box)`,
    `keepsAspectRatio()` and `getSelectionPath()` opt into the same behaviour.
    Items that don't opt in keep their own handles.
- 31d6d13: Sharper and lighter rendering:
  
  - The board is sharp on HiDPI (Retina) screens: the canvas now has one pixel
    per device pixel instead of one per CSS pixel, and follows changes of the
    screen's pixel ratio (moving the window to another screen, zooming the page).
    "Current view" exports are at the screen's resolution too.
  - The board follows its own size, not only the window's: a container that
    grows or shrinks, or a board that starts hidden (in a tab or a dialog) and is
    shown later, now gets a canvas of the right size.
  - Rectangles, circles, lines, arrows and pen and eraser strokes are built once
    and reused on every frame until they change, instead of being rebuilt on each
    pan or zoom. They now scale evenly with the zoom: their hand-drawn wobble no
    longer changes from one zoom level to the next.
  - Moving the pointer or panning with the wheel no longer re-renders the whole
    toolbar on every event.
  - New `getViewSize()` and `getPixelRatio()` methods give the size of the board
    in CSS pixels and the canvas's device pixels per CSS pixel
    (`getCanvasElement().width` is now in device pixels).
- dcc2460: Copy and paste go through the system clipboard. Items copied on one board can
  be pasted into a board in another tab, or another browser. Pasting a picture
  copied elsewhere adds it to the board, and pasting text adds a text item.
  Pasting items that would be out of sight puts them in the middle of the view.
  The context menu's Copy and Cut fill the system clipboard too, even where
  `navigator.clipboard` is missing (pages served over plain HTTP), and its Paste
  reads it, after asking for permission if the browser requires it. Something
  copied in another app after copying on the board is what gets pasted.
  
  New board methods: `pasteFromClipboard(at?)` and `canPasteFromClipboard()`.
  Custom tools can take pasted content with the new `pasteFiles(files, at?)`
  and `pasteText(text, at?)` hooks. The picture tool's `insertPicture(file, at?)`
  (through `getToolInstance("picture")`) can now centre the picture on a given
  point.

### Patch Changes

- fa016f2: Fixes from the pre-release reviews:
  
  - A filled rectangle or circle is drawn with at most 2,000 hachure lines, and
    fill styles whose cost grows with the shape's area (dots, dashes, zigzags)
    are drawn as hachure. A single shared shape with a tiny `hachureGap` could
    otherwise freeze or crash every viewer's tab.
  - Items keep only the data they know. Rectangles, circles, lines and arrows
    keep only the Rough.js options the board checks. Pen, eraser and text items
    keep only their own options, and pen and eraser points only their
    coordinates. Unknown keys are no longer kept, exported and sent on. A tiny
    line dash no longer stalls Safari, and options that make Rough.js throw no
    longer skew everything drawn after them.
  - A sticky note, pen stroke, eraser stroke or text without colours (from an
    import or a peer) gets the tool's default colours, instead of breaking the
    options panel.
  - Delete and Backspace remove texts and sticky notes too, like the context
    menu's Delete, except while their editor is open.
  - The text and sticky-note editors take the focus once, when editing starts,
    instead of pulling it back at every redraw. Escape ends editing and gives
    the focus back to the board, with the item still selected.
  - A picture that finishes loading during a drag waits for the drag to end,
    instead of joining its undo step and switching tools.
  - A cancelled touch (a system gesture, palm rejection) ends the gesture.
  - The board's text is marked with its locale (`lang`), so screen readers read
    it in the right language.
- 25bd0cb: The board's screen-reader hint now also mentions Ctrl+A (Cmd+A on Apple
  devices) to select every item, and Shift+F10 to open the actions menu. The
  Turkish hint names the Backspace key correctly.
- 5f525ba: Fix freehand strokes that could not be resized back up once squeezed to their
  minimum width or height. The stroke was flattened onto a single line, which
  lost its shape; it now keeps a sliver of its shape, so it grows back as it was.
- ae2c95c: Fix a whiteboard that is removed from the page and added back (moved in the
  page, or hidden and shown again by a tab panel or a router):
  
  - It no longer goes blank and stops responding. Detaching it used to re-render
    the element empty, so it came back with a new canvas while it kept drawing on
    the old one, and stopped following its size and keyboard shortcuts.
  - A drag cut short by removing the board is ended and recorded as one undo
    step, instead of staying open until the next one.

## 0.7.1

### Patch Changes

- 376fd93: Upgrade dependencies: `i18next` to 27.2.11, `lucide` to 1.89, `uuid` to 14.0.3,
  `vite` to 8.4.2, `unplugin-dts` to 1.1.2, `@changesets/cli` to 3.1, Playwright
  to 1.65.2 and `axe-core` to 4.14.1, along with all their transitive
  dependencies.

## 0.7.0

### Minor Changes

- 6a5e572: Make the whiteboard usable without a mouse and readable by assistive
  technology. Every tool button now carries a name and its pressed state, the
  toolbar is a single tab stop walked with the arrow keys, the sliders and colour
  swatches are labelled controls (the swatches are radio buttons grouped under
  their "Stroke" or "Fill" heading), and the menus open from the keyboard instead
  of on hover alone. The canvas itself is focusable and describes what it holds:
  Enter moves through the items, the arrow keys move the selected one or pan the
  board, Backspace deletes it and Escape deselects — each announced in a live
  region. The muted text colour was also darkened to meet the contrast minimum.
- ee421b1: Ask for confirmation before the clear tool empties the board, instead of wiping
  it on the first click. The dialog is a native modal `<dialog>`, so it traps
  focus, closes on Escape and hands focus back to the button that opened it;
  cancelling — with the button, Escape, or a click outside the panel — leaves
  both the board and the previously selected tool untouched.
  An already empty board still clears straight away, since there is nothing to
  lose, and the new `skip-clear-confirmation` attribute turns the dialog off
  for apps that have their own safeguards. Tools can reuse the same dialog
  through the new `confirm()` method.

## 0.6.2

### Patch Changes

- 41965e0: Upgrade dependencies: `lucide` to 1.33, `uuid` to 14.0.2, `vite` to 8.2.2, and
  TypeScript to 7 — whose native compiler no longer ships the JavaScript compiler
  API, so `@typescript/typescript6` comes along with it to keep `unplugin-dts`
  able to generate the type declarations.

## 0.6.1

### Patch Changes

- 3480f9d: Replace the native `<select>` of the zoom picker with a dropdown built like the
  rest of the app (frosted panel, accent highlight, check mark on the active
  level, closes on Escape or on an outside click). It also displays the exact
  zoom level, including the in-between values that wheel and pinch zooming
  produce, which a fixed list of options could not.

  Polish the selection: boxes and resize handles are now rounded, sit slightly
  away from the item, and follow the `--sw-accent` token, so theming the
  whiteboard also themes what is drawn on the canvas. Hovering an item shows a
  quieter version of the same box, and resize handles light up under the pointer
  with a cursor showing which way they resize. Their grab area is sized in screen
  pixels too, so handles stay easy to catch when zoomed out — previously it was
  measured in world units and shrank with the zoom level.

- 6d504ff: Fix selection and hover boxes that some items were overflowing: arrowheads now
  count towards the arrow bounding box (they used to fall entirely outside it on a
  horizontal or vertical arrow), thick lines account for their stroke width, and
  text boxes are derived from the real glyph metrics so tall accents and
  descenders stay inside them at any font size. The boxes are also drawn with a
  small padding, which covers the few pixels by which the sketchy (Rough.js)
  strokes wobble around the shapes they are drawn from.

## 0.6.0

### Minor Changes

- c36d97f: Rename the `hideLocalePicker` property to `hide-locale-picker`.

### Patch Changes

- 86ae5c1: Add two more PNG export options next to "current view": "full view" (frames
  every item on the board, regardless of pan/zoom) and "selected area" (drag a
  rectangle on the canvas to export just that region). Exposed programmatically as
  `downloadFullViewAsPng()`, `startAreaExport()` and `downloadRegionAsPng()`.
- c36d97f: Internal refactor: split the large `SimpleWhiteboard` element into focused
  pieces — `HistoryController`, `ExportController`, `CanvasRenderer`,
  `PointerInputController` and `ItemStore` controllers, plus footer/tool-options
  render helpers. The public API and behavior are unchanged; the element now just
  coordinates these collaborators, which are each far easier to read and test.

## 0.5.1

### Patch Changes

- d79729f: Add a `hide-tool-options` attribute to hide the floating tool-options panel.
  This is useful for a compact or embedded board where the panel would otherwise
  cover the canvas. The tools themselves keep working; only the per-tool controls
  (color, size, …) are hidden.

## 0.5.0

### Minor Changes

- 586adeb: Add an arrow tool: draw arrows with an arrowhead, resizable from both ends
- 98965e0: Rework the eraser into a proper object eraser. Instead of painting
  background-colored strokes (which only worked when the color matched the
  background and left phantom items behind), it now removes the items it touches
  as you drag over them. Thin shapes (lines, arrows, pen strokes) use precise
  hit-testing so you only erase what you actually touch, a dashed circle shows the
  eraser size, the whole stroke is a single undo step, and removals are propagated
  through the `items-updated` events so they stay in sync with other clients.
- e305d45: Add a sticky-note tool: a colored, resizable note with editable, wrapping text (syncs through the existing item events)

## 0.4.0

### Minor Changes

- 231c095: Move canvas using the middle click
- aad45b9: Allow to customize theme
- 6ab1595: Enable the dotted background by default (disable it with `dotted-background="false"`)
- 9db2751: Add stacking-order controls: move a selected item forward/backward or to the front/back, propagated through a new `reorder` event (`moveItemForward`/`moveItemBackward`/`bringItemToFront`/`sendItemToBack`/`moveItemToIndex`/`applyItemsOrder` API)
- 25a9eea: Add undo/redo (toolbar buttons, `Ctrl`/`Cmd`+`Z` shortcuts, and `undo()`/`redo()`/`canUndo()`/`canRedo()` API)

### Patch Changes

- 47a93e5: Improve zoom
- eb16827: Improve the look and feel of the hamburger menu (icons, active-language indicator, open/close animation, close on outside click / Escape) and give every floating panel the same frosted, translucent background (menu, tool options, toolbar, footer)

## 0.3.13

### Patch Changes

- 1d5729a: Upgrade various dependencies and pin `lucide` to version 0.562.0, as the package is broken for the newer releases (see: https://github.com/lucide-icons/lucide/issues/4027).

## 0.3.12

### Patch Changes

- ef30a9c: Upgrade dependencies

## 0.3.11

### Patch Changes

- 4d44435: Add tool-updated events

## 0.3.10

### Patch Changes

- 58f67d5: Add tooltips for tools

## 0.3.9

### Patch Changes

- 09aeae3: The fill is not dependent of the stroke width anymore
- 2a80426: Fix location of pictures
- 8db1866: Automatically ask for the picture when selecting the tool

## 0.3.8

### Patch Changes

- 5f47338: Improve bounding boxes of some kind of items

## 0.3.7

### Patch Changes

- 4c33018: Dynamically update the cursor style

## 0.3.6

### Patch Changes

- 3166a7c: Rectangle: autoselect once item is added
- 55c3e7b: Reduce bundle size
- a999abb: The text tool feels more interactive, as some little bugs have been fixed.
- ccc1c02: Line: autoselect once item is added
- a23646b: Circle: autoselect once item is added

## 0.3.5

### Patch Changes

- 17a92d3: Improve text tool to allow users to edit text content directly from the canvas.

## 0.3.4

### Patch Changes

- 484dfbe: Fix an edge case where picture items could not be selected anymore
- 3fc3d2d: Make sure that rectangle items can be selected in all cases

## 0.3.3

### Patch Changes

- 99cb3a6: It is possible to configure the max size of a picture
- 3c2f651: Cancel hover effect if the user is not selecting an item

## 0.3.2

### Patch Changes

- df245ba: Inline locales files instead of having them generated as modules
- f574cb6: Handle wheel events for zooming and moving on the canvas.

## 0.3.1

### Patch Changes

- 08b4cd5: Add "tool-registered" event
- bc6b3b2: Most of the items can be resized
- ce7589a: Add "ready" event

## 0.3.0

### Minor Changes

- 0cd2603: Rewrite some of the logic to have a separation between elements, tools and items.

## 0.2.16

### Patch Changes

- e0ab727: Delete the selected item by using the backspace key.
- 6c1b81c: Show the whiteboard item that gets hovered

## 0.2.15

### Patch Changes

- 2ecd651: Set the date and time in the generated name file for the export
- e41627f: Custom style for delete buttons
- 7c28353: Switch to Lucide Icons

## 0.2.14

### Patch Changes

- f51017a: Remove language picker from the bottom, as it is already available in the menu.
- ff76981: Add more languages

## 0.2.13

### Patch Changes

- 27fbf55: Export Text tool

## 0.2.12

### Patch Changes

- faaefbf: Pinch to zoom support

## 0.2.11

### Patch Changes

- 262577e: Add top menu

## 0.2.10

### Patch Changes

- 3eeb721: Add i18n support

## 0.2.9

### Patch Changes

- b9d049b: Pictures are by default at max 80% of the canvas size
- b1662ab: Add basic save button
- 870a968: It is possible to set a custom size for a picture

## 0.2.8

### Patch Changes

- f2d10aa: Some minor styles tweaks

## 0.2.7

### Patch Changes

- fc99c50: Add basic eraser tool
- 2a71cc4: Add basic zoom controls

## 0.2.6

### Patch Changes

- f9f4415: Create Text tool

## 0.2.5

### Patch Changes

- 162bdec: Improve color selection for the different tools

## 0.2.4

### Patch Changes

- 1a92683: Improve tools options:

  - more logical order
  - full width
  - use ranges (with defined steps) for the stroke width

## 0.2.3

### Patch Changes

- 3017bb9: The user can now move items by using the Pointer tool.

  Just click on an item to select it, click again on it and drag it to move it around.

## 0.2.2

### Patch Changes

- e84af68: Add `debug` property
- aa8124b: Fix an issue where the picture add event had a null value

## 0.2.1

### Patch Changes

- cc8c5eb: Export tools and types

## 0.2.0

### Minor Changes

- b08bfbb: **Refactoring:** tools should be added as child of the `simple-whiteboard` element.

  This change is helpful for the future, as it will allow to add more tools easily.
  The main goal is to make the code more readable and maintainable.

### Patch Changes

- 357d000: Change tool colors
- 118aee5: Create Picture Tool

## 0.1.1

### Patch Changes

- fda1a5d: Improve exports.

## 0.1.0

### Minor Changes

- 9881c49: Initial release

## 0.1.0

### Minor Changes

- 8627a4a: Initial release
