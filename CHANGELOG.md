# @ludovicm67/simple-whiteboard

## 0.9.0

### Minor Changes

- 315b11d: Curve lines and arrows. Drag the small handle in the middle of a selected line or arrow to bend it: the drag adds a bend there, and each piece between bends gets its own middle handle for more. Double-click a line to add a bend where you clicked, or a bend to take it away. The options panel's new Curve slider bows the line from the keyboard or with a single click. The arrowhead follows the end of the curve. Picking, erasing, the selection outline, moving, turning, resizing in a group and exports all follow the curve.
  
  Bends are stored in the item's optional `points` data (up to 100), so straight lines and existing boards don't change. Custom items can use the new `followingResizeHandle(name)` and `doubleClickOperation(x, y, tolerance)` hooks, and the `kind` of a resize handle (`"bend"` or `"add"`).
- be5e118: Draw freehand from the keyboard. With the pen tool, `Enter` on the board (or on the pen's toolbar button once it is chosen) starts a stroke in the middle of the view, with its tip shown as a ring. The arrow keys draw: `Shift` takes bigger steps, two keys held together draw a diagonal, and the view pans when the tip reaches its edge. `Enter` or `Space` finishes the stroke as one undo step, `Escape` takes it back, and a click ends it. Screen readers are told how when a stroke starts. Custom tools that draw along a path can opt in with the new `keyboardStroke()` tool hook.

### Patch Changes

- dce21d7: The Curve slider of a line or an arrow keeps all its bends. It used to replace them with a single one. It now bends the line more or less while keeping its shape: every bend moves away from (or toward) the straight line between the ends in proportion. At 0 they lie flat on that line, and going back brings the same shape back while the slider keeps the focus. Bends that are all flat are lifted into an arc.
- c2bffe1: `exportItems()` leaves out a text or sticky note that was opened but not typed into yet. Peers only hear of such an item once it holds something, so a board brought up to date with `exportItems()` (for example a tab that joins) could keep an empty box forever after the text was abandoned.

## 0.8.0

### Minor Changes

- 9465812: Languages and accessibility polish.
  
  Languages:
  
  - Portuguese from Portugal (`pt-PT`) and Latin American Spanish (`es-CL`,
    `es-CO`, `es-MX`, `es-PE`) get their own wording instead of Brazilian and
    Spain Spanish. Argentinian Spanish now keeps to vos throughout and says
    Enter, as Argentinian keyboards do.
  - Translation fixes: Polish "Kolor", Czech "Šířka", the line options of
    shapes (no longer "border" in Spanish, Czech, Polish and Turkish), "Fill"
    as a noun, "selection cleared" no longer read as erased in French, Spanish,
    Portuguese and Polish, consistent German, Turkish and French wording.
  - The zoom list follows a language change, and shows its levels in the
    board's language ("100 %" in French, "%100" in Turkish).
  - Key names follow the language in the board's description and the context
    menu ("Strg+A" in German).
  - The board's `lang` is the language it is shown in (`en` for an untranslated
    `ja`), removing the `locale` attribute goes back to English, and the
    language menu checks the closest entry for a language it does not list
    (English for `en-GB`).
  - Exported files are named in the board's language, with the local time.
  - `I18nContext` gains `getResolvedLocale()` and `itemDescription(item)`, and
    `getSupportedLocales()` lists the languages the board has translations for.
  
  Accessibility:
  
  - Texts and sticky notes are announced with their first words when they are
    selected or deleted from the keyboard, and pictures with a description: a
    selected picture's options panel has an Alt text field, kept in the
    picture's optional `alt`.
  - The main menu's submenus stay open while the pointer crosses the gap to
    them, and Tab out of the menu or the zoom list no longer drops the focus to
    the page in Firefox.
  - Undo, Redo, the layer buttons and the custom colour picker no longer read
    their name a second time as a description, the custom colour picker holds
    the colour in use, and hidden tooltips stay out of screen reader browsing.
  - Reduced motion also stops the menu's and the zoom list's animations.
  - Windows high-contrast mode: the focused colour swatch stands out from the
    chosen one, the size slider's track shows, and a disabled size field looks
    disabled (it does in every theme now).
  - The options panel no longer runs under the footer, and the text and sticky
    note tools show the size and colour new items will get.
- 0a14124: 0.7.0 made the whiteboard usable from the keyboard and readable by screen
  readers: a focusable canvas, a toolbar walked with the arrow keys, Enter to step
  through the items, the arrow keys to move the selected one, and announcements
  in a live region. This release goes further, so that the board can be used
  with the keyboard alone, and it is designed and tested against WCAG 2.2 AA in
  both themes (axe, with its WCAG 2.0, 2.1 and 2.2 A and AA rules, on every
  change, and end-to-end tests of the keyboard and screen-reader behaviour).
  
  Keyboard:
  
  - Draw without a pointer: with a drawing tool, Enter on the board adds its
    shape in the middle of the view; so does Enter again on the chosen tool's
    toolbar button, which then moves the focus to the board. Texts and sticky
    notes open for typing. Enter on the active tool, when it cannot draw from
    the keyboard, selects it again, as a click does.
  - Alt with the arrow keys resizes the selection (Shift for bigger steps), as
    the arrow keys already moved it. Each change is one undo step. When the
    selection cannot be resized, Alt with an arrow key does nothing, rather than
    making the browser go back.
  - Each row of colour swatches is now a single tab stop, walked with the arrow
    keys, Home and End, like the toolbar.
  - The main menu and the zoom list, which opened from the keyboard already,
    now behave as menus: Enter, Space or the arrow keys open them on an entry,
    the arrow keys, Home and End move between entries, Right and Left open and
    close a submenu, Escape closes them back on their button, and Tab moves on,
    closing them. The menu is no longer announced as an empty list.
  - A click from assistive technology on the toolbar, the main menu or the zoom
    list acts like the keyboard (moving the focus into the menu, or adding the
    chosen tool's shape), however it reports its click count.
  - The focus goes somewhere sensible: deleting from the panel leaves it on the board,
    the Arrange, Undo and Redo buttons keep it when they run out of moves,
    inserting a picture moves it to the board, and closing a menu from inside
    gives it back to its button. Delete and Backspace only delete from the
    canvas or the options panel, not from the toolbar or the menus.
  
  Screen readers:
  
  - The canvas is exposed as an application ("whiteboard"), so screen readers
    pass the board's keys through, and its description lists the shortcuts:
    Ctrl+A (Cmd+A on Apple devices) to select everything, Shift+F10 for the
    actions menu, Enter with a drawing tool, Alt+arrow keys to resize.
  - More of what happens is announced: on top of selecting and deleting items,
    adding, moving and resizing them, undo and redo, changes to the stacking
    order, exporting an area (and cancelling it), inserting a picture (or failing
    to), and clearing the board. Holding an arrow key (alone, with Alt, or in the
    Width, Height and Rotation fields) announces the result once it stops, not
    at every step.
  - The zoom button's name includes the zoom level, and the Clear button is no
    longer announced as a toggle.
  - Everything is translated, colour names and the menu button included; the
    board's text is marked with its locale (`lang`), and language names in the
    picker with their own. The Turkish hint names the Backspace key correctly.
  
  Seeing and pointing:
  
  - Resize handles (corners, sides and the ends of lines) and the rotation
    handle are 24-pixel targets, so they are easier to grab (WCAG 2.2 target
    size). On an item too small for them, the resize handles shrink, so the
    item can still be dragged.
  - Windows high-contrast (forced colours) mode shows the chosen tool, colour
    and zoom level.
  - Swatches have an outline, and sliders a track, that contrasts at least 3:1
    with the panels, in both themes (the `--sw-swatch-outline` token).
  - The toolbar tooltip stays while the pointer moves onto it, stays under its
    button on a board away from the page's left edge, and Escape hides it from
    anywhere.
  
  For integrators and custom tools:
  
  - `announce(message, whenKeysStop?)` on the board says something through its
    live region. With `whenKeysStop`, it waits until keys stop repeating and
    only the last such message is said.
  - Tools can return `true` from `isAction()` for a button that runs a one-off
    action rather than switching to a mode, and opt into drawing from the
    keyboard with `keyboardGesture(center)`: return the press and release
    points of the drag that draws the tool's item, or `null` (the default).
  - A custom tool without translations is announced by its name, as in the
    toolbar, rather than by a translation key.
- 01bed85: Turn an item to any angle without dragging: with a single item selected, the
  options panel has a Rotation field (in degrees, clockwise) under its size.
  Typing an angle, or stepping it with the arrow keys, turns the item around
  its centre, as one undo step, and announces the new angle; a value it refuses
  is explained under the field. For a line or an arrow, it is the direction
  from its start to its end, so a line added from the keyboard or with a click
  can be set to any slope.
  
  New methods: `getSelectionAngle()` and `rotateSelectionTo(degrees)`.
- fa016f2: Make shared boards safer to draw, and fix several editing issues:
  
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
    the focus back to the board, with the item still selected (unless it is a
    text left empty, which is removed).
  - A picture that finishes loading during a drag waits for the drag to end,
    instead of joining its undo step and switching tools.
  - A cancelled touch (a system gesture, palm rejection) ends the gesture.
  
  Breaking: rectangles, circles, lines and arrows now keep only the Rough.js
  options the board checks: colours, stroke width, fill style and weight,
  roughness, bowing, hachure, curve, dash and zigzag settings,
  `maxRandomnessOffset`, `simplification`, `seed`, `preserveVertices` and the
  `disableMultiStroke` flags. Other options set from code or by a peer (such as
  `strokeLineDash`), which used to be kept, are dropped when the item is
  created or updated, so they are no longer drawn, exported or sent on.
- 9ef8e39: Add an `exports` map to the package. Its entry points are now the package
  root, `./standalone` (the single-file build, see the entry about
  dependencies) and `package.json`. **Breaking:** imports reaching into `dist/`
  files no longer resolve. The types that custom tools and items use in their signatures
  (`DrawingContext`, `BoundingRect`, `Point`, `ResizeHandle`, `RoughCanvas`,
  `RoughCanvasOptions`, `CoordsContext` and `Placement`) are now exported from
  the package root, so they no longer need a deep import.
  
  The 14 regional locales that were exact copies of their base language
  (`fr-FR`, `en-US`, `pt-BR`, …) are no longer bundled: i18next falls back to
  the base language for them, so every locale code accepted before still
  works.
- 4d8affb: Make undo and redo per user, so they work alongside collaboration.
  
  Undo now only reverts this board's own changes, item by item. Changes applied
  from elsewhere (with `sendEvent = false`, `importItem`, `updateItem`,
  `setItems` or `clear()`) are never undone, deleted, or folded into a local undo
  step. Undoing a removal puts the item back between its former neighbours (for
  peers too: undo sends the order after the item), and undoing a stacking-order
  change only moves that item back. Undo steps also
  store only the items they changed, rather than a copy of the whole board, which
  saves a lot of memory on boards with pictures. An option set in the panel, or
  text being typed, is its own undo step, available as soon as the change is
  made, and is no longer undone together with the next delete, clear, arrange
  or paste.
  
  Breaking changes for collaboration layers:
  
  - Undo and redo emit `add`, `update`, `partial-update`, `remove` and
    `reorder` events instead of a single whole-board `set` event, which is no
    longer emitted. Peers apply them like any other change.
  - `update` events carry the exported item (as `add` events do) instead of the
    live item, which could not be sent over `postMessage`. `updateItem()` and
    `updateItemById()` accept an exported item; `updateItem(id, item)` refuses
    an item carrying another id.
  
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
    and keys pressed in it stay in it. It stays inside a short board and
    scrolls, as the zoom list and the language list do, and opened from the
    keyboard with every entry disabled, it still takes the focus, so Escape
    closes it.
  - New shortcuts: `Ctrl`/`Cmd`+`C`, `X`, `V` and `D` copy, cut, paste and
    duplicate the selection; `Ctrl`/`Cmd`+`]` and `[` bring it forward or send
    it backward, all the way with `Shift`. Copied items can be pasted into
    another board (see the system clipboard entry for other tabs). They do
    nothing while the context menu or the confirmation dialog is open.
  - Double-clicking a text or a sticky note edits it.
  - The right mouse button no longer draws with the drawing tools, and the
    browser's own context menu no longer opens over the board (its
    `contextmenu` event is cancelled).
  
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
  - Custom items follow the theme by passing the colours they draw with
    through the drawing context's `color()`, when it is set
    (`context.color?.(color) ?? color`).
  - A `--sw-*` token set on the element applies to both themes; to change only
    the dark one, set it on `simple-whiteboard[theme="dark"]`.
  - Fix: overriding a `--sw-*` token on the element now also reaches the menu
    and the zoom list, which used to keep their own copies of the defaults.
- 66f43a5: A text left empty no longer lingers or comes back:
  
  - It is removed when its editing ends (Escape, Tab out of its editor, a click
    elsewhere, another tool, another item selected), for collaborators too, and
    the removal is announced. Ending a text's editing records what was typed as
    an undo step.
  - Undo and redo never bring back an empty text, and dropping it no longer
    splits the undo step of a drag that ended its editing. Adding a text and
    typing in it are one step, and undo after emptying a text brings back what
    it said.
  
  New: `discardItem(id)` on the board removes an item that turned out unwanted
  the same way, and tools say which of their items are blank with the
  `isBlankData(data)` hook, which `discardItem()` follows.
- 75e64ba: Stop bundling the dependencies into the package's main file:
  
  - `dist/index.js` now imports Lit, i18next, Rough.js, perfect-freehand, Lucide
    and uuid instead of carrying its own copy of each. Your bundler installs and
    dedupes them like any other dependency: an app that already uses Lit loads it
    only once (and gets Lit's development build while developing). The main file
    is about 74 kB gzipped, a little more than 0.7.1's 72 kB, which had all of
    them inside: this release's new features take most of the room they leave.
    Your bundler adds the dependencies you don't already have.
  - A new `dist/standalone.js` (about 100 kB gzipped) keeps everything in one
    minified file, for pages
    without a bundler that load the component from a CDN with
    `<script type="module">`. It is also exported as
    `@ludovicm67/simple-whiteboard/standalone`.
  
  **Breaking:** if you load `dist/index.js` directly in the browser (from a CDN,
  without a bundler or an import map), switch to `dist/standalone.js`.
- 90485a3: Check items that come from outside the board before using them:
  
  - Each built-in tool now describes its items' data. An item imported or
    received from a peer (`importItem`, `importItems`, `updateItem`) whose data
    does not fit is skipped with a console error naming the item and the field
    (or throws, with `shouldThrow`): for example a coordinate that is a string or
    not finite, a pen stroke that is not a list of points, text that is not a
    string, or a shape so large (beyond ±1,000,000 units) that drawing it would
    freeze the page. A pen or eraser stroke without points is refused too (it
    broke pasting and exporting), and the pointer, move and clear tools refuse
    items of their type, which only made invisible items that could not be
    selected.
  - A freehand stroke is also checked by the shape it fills: one zigzagging
    back and forth within a couple of units passed the check on its points, yet
    the round corners added at each turn could make filling it take seconds to
    minutes on every redraw. Strokes whose outline crosses a line more than
    4,000 times are refused; real strokes stay far below that.
  - A partial update applied silently (`partialItemUpdateById(id, updates,
    false)`, the way a peer's change is applied) is refused the same way when it
    would leave the item invalid.
  - Custom tools can describe their own items by overriding
    `validateData(data)`, which returns what is wrong or `null`. Tools that do
    not override it accept anything, as before.
  
  Everything the built-in tools create passes these checks: the text and
  sticky-note editors, for example, hold at most 100,000 characters, like an
  item. Styling fields that items saved by earlier versions may lack (such as a
  text colour) stay optional.
- d4b3164: More colours in the tool options:
  
  - Every palette gains a violet preset: violet for strokes and text, lavender
    for fills and sticky notes.
  - Each palette ends with a custom colour picker. While the colour in use is
    not one of the presets, the picker shows that colour, in the ring of a
    chosen swatch (without its check mark).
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
    `Shift` is held. Lines and arrows stretch along with the group: two flat
    lines selected together can be stretched apart (with the handles, the
    Height field or Alt and the arrow keys), while lines on one row cannot.
  - `Backspace`/`Delete` removes every selected item, and the arrow keys nudge
    them all. Each counts as a single undo step.
  - The options panel shows how many items are selected, with a Delete button
    and Arrange controls that move them together and keep their order.
  
  New methods: `setSelectedItemIds()`, `getSelectedItemIds()`,
  `getSelectedItems()`, `isItemSelected()`, `removeItemsByIds()`,
  `arrangeItems()` and `batch()`, to run several changes as one undo step. Items
  can implement `canResizeToBox()` to be resized as part of a group, and
  `canStretchAlong(axis)` to say whether resizing their box changes their size
  along an axis (a flat line has no height). Tools get a
  `handleMouseDown(e)` hook, called with the event of a press of the main button
  before `handleDrawingStart`.
  
  `getSelectedItemId()` and `getSelectedItem()` now return `null` while several
  items are selected.
- fe81272: Fix pictures:
  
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
- 66f43a5: A touch that turns into a pinch no longer draws. When a second finger touches
  the board, what the first one started is taken back, whatever the tool: a
  shape tool no longer adds a shape (and a hidden empty one), the pen no longer
  leaves a dot, a sticky note or text no longer stays, the eraser no longer
  erases, and the move tool no longer jumps when the fingers are lifted. The
  tool the touch started with is chosen again.
  
  Tools get a new `handleDrawingCancel()` hook, called instead of
  `handleDrawingEnd()` in that case; by default it ends the drawing.
- f44ab26: Most of what takes a drag can now be done without one, and what the keyboard
  reaches stays in view. (Freehand drawing and erasing still trace a path, and
  turning several items together to an angle other than a quarter turn still
  takes the rotation handle.)
  
  - The options panel shows the width and height of the selection, to type or
    step through: resizing without dragging a handle. What is being typed is
    kept while the board redraws (a hover, a peer's change) and only applies to
    the selection it was typed for. A value below 1 is refused, with the reason
    shown under the field and announced, a size is capped at 1,000,000 world
    units (the largest an item may be), and a horizontal line has no height to
    set (nor a vertical one a width).
    The selection keeps its top-left corner in place, also when it keeps its
    proportions (a circle, a text), as with Alt and the arrow keys.
    `getSelectionSize()` and `resizeSelectionTo(width, height)` do the same from
    code.
  - A click with the rectangle, circle, line or arrow tool adds the shape at
    the size it gets from the keyboard, rather than an empty one.
  - A click with the move tool brings that point to the middle of the view, and
    the zoom list starts with "Fit to content", which shows every item
    (`fitToContent()`).
  - An area to export can be picked with two clicks, one per corner. Only the
    main button picks corners (a right click no longer exports), and panning or
    zooming between the two clicks no longer shifts the first one. Choosing
    "Selected area" in the menu moves the focus to the board, where Enter
    exports the selection or the view. The area being chosen follows the
    theme's colours.
  - An item selected, moved, resized or duplicated from the keyboard is brought
    into view, clear of the panels, and so is a text or sticky note being
    edited. A shape drawn from the keyboard goes in the middle of the part of
    the view the panels leave uncovered. `scrollItemsIntoView(ids)` and
    `getClearViewRect()` are available to custom tools.
  - On a narrow board, the options panel takes at most 40% of the height, and
    scrolls.
  - Announcements name items by what they are ("Drawing deleted", "Picture
    added"), with new `item-<type>` translations and
    `I18nContext.itemLabel(type)`; a custom tool without one keeps its tool's
    name, which `I18nContext.toolLabel(name)` gives. Where a language makes words agree with the item, the messages are
    worded so they always do ("Élément ajouté : Flèche").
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
- 06905d7: Drawing, editing and exporting fixes.
  
  Text and sticky-note editors:
  
  - The editor is created when editing starts and removed when it stops, rather
    than one hidden editor for every text and note on the board. It takes the
    focus at once, so keys typed straight after the click are not lost.
  - The text editor follows the zoom and the font size, and both editors are
    labelled in the board's current language.
  - Tab ends a note's editing and moves on, as it already did for a text.
    Resizing a text or note while editing it keeps the focus in its editor.
  - A turned text stays in place while it is typed into.
  
  Drawing:
  
  - On a right-to-left page, texts are drawn in their own box, left to right;
    the editors follow the direction of what is typed.
  - Sticky notes wrap Chinese, Japanese and Korean text, and words wider than
    the note, as their editor does, and keep the spaces a paragraph starts with.
  - A note with the default text colour gets light text on a dark custom paper,
    and a paper colour that cannot be read is drawn with the default paper,
    rather than black.
  - A rectangle or circle smaller than its stroke no longer grows past its box:
    it shows as a solid block (or disc) of the stroke's colour that fills it.
  - The box of a pen or eraser stroke holds all of its ink, so the stroke is not
    cut off at the edge of the view or of an exported area, and is picked
    wherever its ink is.
  - The barbs of a thick arrow can be picked.
  - A shape dragged back to where it started is not added.
  - In Windows high-contrast mode, the drawings follow the system's light or dark
    background, so they stay visible on it.
  
  Exports:
  
  - `downloadCurrentCanvasAsPng()` now returns a promise. It leaves out the
    selection, hover and tool overlays, draws the items in their own colours
    whatever the theme, and waits for pictures still loading.
  - `downloadRegionAsPng()` downloads nothing for a region without a finite,
    positive size.
  - The size limit of an export (4096 pixels on its longest side) includes the
    padding around the full view.
  - Images are encoded off the main thread (`toBlob`), a background colour that
    cannot be read gives a white background rather than a black one, and the
    dots follow the `--sw-dots` token of a light board.
  
  Pictures:
  
  - Dragging a corner of a picture keeps its proportions; Shift frees them. Custom
    items can do the same by returning `true` from
    `keepsAspectRatioUnlessShift()`.
  - An inserted picture lands clear of the panels, and a tiny picture is shown at
    least 64 units on its longest side. An `image/jpg` file stays a JPEG.
  - `partialUpdate({ src: null })` on a picture item takes its picture away.
- badf91d: Turn items, alone or together.
  
  - A round handle above the selection turns it: a single item around its
    centre, several items around the middle of their group. `Shift` snaps to
    steps of 15°, and the angle is shown next to the pointer while turning. The
    context menu turns the selection by a quarter, either way, which is
    announced.
  - Rectangles, circles, freehand strokes, texts, sticky notes and pictures keep
    their angle, in degrees clockwise, as `rotation` in their data (left out
    when they are not turned, so existing boards are unchanged). Lines and
    arrows turn by moving their ends, so a line or an arrow with a `rotation`
    of its own is refused.
  - Turned items are drawn, hovered, picked, erased and exported by their
    turned shape, and the selection rectangle selects them once it holds the
    box around them as drawn. Their selection box turns with them, and resizing
    them keeps the opposite side in place. The text and sticky note editors
    turn with their item.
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
  - Text can now be resized: its font size follows the box, and resizing it
    from one side keeps the other side in place. Circles stay round, and
    holding Shift keeps the proportions of any item. A resized item never flips
    over or shrinks to nothing.
  - Lines and arrows are outlined by a soft band along them, with a round
    handle on each end, instead of a mostly empty box.
  - For custom items: `isResizable()`, then `resizesAsBox()`,
    `resizeToBox(box)`, `keepsAspectRatio()` and `getSelectionPath()` opt into
    the same behaviour.
    Items that don't opt in keep their own handles.
- 31d6d13: Sharper and lighter rendering:
  
  - The board is sharp on HiDPI (Retina) screens: the canvas now has one pixel
    per device pixel instead of one per CSS pixel, and follows changes of the
    screen's pixel ratio (moving the window to another screen, zooming the page).
    "Current view" exports are at the screen's resolution too.
  - The board follows its own size, not only the window's: a container that
    grows or shrinks, or a board that starts hidden (in a tab or a dialog) and is
    shown later, now gets a canvas of the right size. The element is a block
    that fills its container's height, as the board always did: a `width` or
    `height` set on it applies, and so does `hidden`.
  - Rectangles, circles, lines, arrows and pen and eraser strokes are built once
    and reused on every frame until they change, instead of being rebuilt on each
    pan or zoom. They now scale evenly with the zoom: their hand-drawn wobble no
    longer changes from one zoom level to the next. The size of texts and
    freehand strokes is likewise computed once and kept until they change,
    instead of on every frame and pointer move.
  - Moving the pointer or panning with the wheel no longer re-renders the whole
    toolbar on every event.
  - New `getViewSize()` and `getPixelRatio()` methods give the size of the board
    in CSS pixels and the canvas's device pixels per CSS pixel
    (**breaking:** `getCanvasElement().width` is now in device pixels).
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
  and `pasteText(text, at?)` hooks. The picture tool has a new
  `insertPicture(file, at?)` method (through `getToolInstance("picture")`) that
  adds a picture from a `File`, centred on a given point or in the view, as one
  undo step.
- 3e7ad99: The board and its tools start up, come and go more reliably:
  
  - `ready` now fires once the tool elements have registered, including tools
    loaded by a separate script. Items imported in a `ready` listener are kept,
    instead of being skipped with "Tool not found". An element in the tools
    slot that is still not defined after 10 seconds no longer holds `ready`
    back: it is left out, with a warning, and registers if defined later.
  - The selection tool is active at load, and shown as pressed in the toolbar.
  - Clear is a one-off action: it never stays the active tool. The tool in use
    stays active, and cancelling the dialog keeps the selection and the text
    being edited.
  - `setCurrentTool(name)` returns whether the tool exists: an unknown name is
    ignored, with a warning. Picking the active tool again changes nothing.
    Called before `ready`, it takes effect once the tools have registered.
  - Tool elements register as soon as they are connected, and leave the board
    when they are taken out of it. A tool element outside a board no longer
    throws, and one moved to another board works there. New method:
    `unregisterTool(tool)`.
  - `confirm()` resolves `false` when the board is not in the page, or is taken
    out of it while the dialog is open, instead of never settling and blocking
    the board's keys. Its button labels default to "OK" and "Cancel".
  - Enter or Space on the picture button opens the file chooser, as a click
    does.
  - `fitToContent()` leaves a board with no size (hidden, or not in the page)
    as it is, instead of zooming out to 25%.
  - The colour swatch element is now named `simple-whiteboard-color-select`, so
    it no longer clashes with another library's `color-select`, and its
    `color-click` event stays inside the board. Loading a second copy of the
    library no longer throws on the elements it already defined.
  - `getSelectionSize()` is documented and typed with the `x` and `y` it
    returns.
- 66f43a5: Better TypeScript declarations:
  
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

### Patch Changes

- 790e5f9: Pointer, touch and keyboard input fixes.
  
  - A drag stays with the tool it started with: picking another tool during it
    (from a shortcut or the API) ends it first, a right-click during it does
    nothing, and on a Mac, `Ctrl`+click opens the context menu without drawing.
  - A drag no longer stays stuck when the middle button is pressed during it, or
    when the button is released outside the window. `Escape` cancels a drag,
    putting back what it drew or moved.
  - Touch: a finger resting on the toolbar no longer turns a drawing into a
    pinch, two fingers starting on the same point no longer break the zoom, and
    fingers draw where they are when the page scales the board with a CSS
    transform. A tap gives the board the focus, and a finger can drag an item
    it was not on before.
  - Touch: with the selection or move tool, a long press opens the context menu
    (the drawing tools keep drawing under a finger held still), and a double tap
    on a text or a sticky note edits it.
  - Shortcuts work while a slider or a colour field of the options panel has
    the focus (the arrow keys stay the slider's), on layouts without Latin
    letters (`Ctrl`+`Z` with a Cyrillic layout), and for `[` and `]` typed with
    `AltGr`. The context menu key's own event keeps the selection.
  - Picking a tool leaves "export selected area" mode, and leaving it gives the
    tool its cursor back. A pinch while picking the area pans and zooms instead
    of exporting.
  - The eraser circle stays under the pointer when the view is scrolled or
    zoomed with the wheel, and goes when the pointer leaves the board or the
    finger is lifted.
  - A picture dropped on the board is added where it is dropped, instead of the
    browser opening it in place of the page.
  - `Ctrl`+wheel without a vertical scroll no longer zooms, and `setZoom()` and
    `setZoomAtPoint()` ignore values that are not finite numbers.
- 8496157: What a board makes stays within the limits other boards accept, and no single
  item can freeze a tab:
  
  - Shapes accept tighter Rough.js options: `roughness` up to 3, `bowing` from
    -2 to 2, `maxRandomnessOffset` up to 5 and `fillWeight` up to 10 (the
    defaults sit well inside). Fill lines no longer overlap, and thick or
    cross-hatched fills of a huge shape are drawn with fewer lines.
  - A freehand stroke whose outline would have more than 250,000 points is
    refused, before it takes seconds to check and draw.
  - Moving with the arrow keys, resizing, duplicating, pasting and turning
    several items stop at the edge of the world (±1,000,000 units), so the
    result is never refused by other boards.
  - A pen stroke that would get too many points, or zigzag more than a stroke
    may, ends and goes on as a new one. While drawing, it tells other boards
    about its new points at most once a frame, rather than on every move.
  - A picture whose data would pass 20 MB is stored as WebP (or PNG where the
    browser cannot write WebP), smaller if need be, rather than being refused
    by other boards.
  - A board holds at most 10,000 items: further items are skipped, with a
    console warning. `importItems()` and `setItems()` refuse a longer list as
    a whole.
  - A `blob:` picture is only shown when it holds a PNG, JPEG, GIF or WebP
    image, like `data:` pictures.
  - `addItem()` with the id of an item already on the board replaces it (and
    emits `update`), and `setItems()` keeps the last of several items with the
    same id, instead of keeping duplicates.
  - `export()`, `exportItems()` and the events carry copies of the items'
    points and options: changing them no longer changes the board.
  - `partialItemUpdateById(id, null)`, `updateItem(id, null)`,
    `applyItemsOrder(undefined)`, `importItems(null)` and the like are ignored
    instead of throwing, and pasted text whose items have no data object is not
    taken for copied items.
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
- 66f43a5: Fix texts, sticky notes and freehand strokes:
  
  - A sticky note holding a very long paragraph no longer freezes the page: its
    text is wrapped once, measuring each word once, rather than on every frame.
  - A pen or eraser stroke with very many points no longer breaks hovering and
    exporting in Safari.
  - Text is measured again once a web font has loaded.
  - Exports include a text or sticky note that is being edited.
- ecf59f2: Make undo safe alongside collaborators, and large boards quicker.
  
  - Undo and redo only put back the fields this user changed, and only where
    they still hold what this user set: undoing a move keeps the words a peer
    typed meanwhile, and the change goes out as a `partial-update`.
  - An `update`, `importItem()` or undo of an item of the same type changes the
    item in place: a text being edited keeps its editor open, and a picture no
    longer flashes its placeholder or reloads.
  - A new text is only sent to peers once it holds a character: one left empty
    never reaches them.
  - Selecting, dragging, deleting and undoing thousands of items at once no
    longer takes seconds, off-screen selected items are no longer drawn, and a
    change from a peer no longer reads the whole board. Undo steps share the state of items
    that did not change, so a picture moved many times is not copied for each
    move.
  - Reordering and clearing inside `batch()` or a drag are part of that undo
    step. Clearing an empty board records nothing and emits nothing.
  - Undo, redo, paste and duplicate are ignored in the middle of a drag; a paste
    arriving then waits for the drag to end. Empty texts are not pasted.
  - `resetWhiteboard()` now behaves like `clear()`, which the history takes
    into account, so undo no longer brings back what it removed.
  - The docs explain which concurrent changes converge between boards, and how
    to keep boards exactly in step.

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
