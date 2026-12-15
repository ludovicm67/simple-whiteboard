# Simple Whiteboard

[![NPM](https://badge.fury.io/js/@ludovicm67%2Fsimple-whiteboard.svg)](https://npm.im/@ludovicm67/simple-whiteboard)
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard?ref=badge_shield)

**[Home](https://simple-whiteboard.ludovicm67.fr/)** · **[Docs](https://simple-whiteboard.ludovicm67.fr/api.html)** · **[Demo](https://simple-whiteboard.ludovicm67.fr/app.html)**

Simple Whiteboard is a simple web-based whiteboard application that allows users to draw on a canvas.
It works with a mouse, a pen, a touch screen, or the keyboard alone, with a
screen reader, and with a pointer that cannot drag.

The application is built as a Web Component using [LitElement](https://lit.dev/).
This allows the whiteboard to be easily embedded in any web application regardless of the framework used.

## Features

- Different drawing tools:
  - Rectangle
  - Circle
  - Line
  - Arrow
  - Pen
  - Text
  - Sticky note
  - Picture
- Move the canvas using the Move tool, the middle mouse button, or scrolling
- Select several items with a selection rectangle or `Shift`+click, then move,
  resize, turn, duplicate or delete them together
- Turn items with the handle above the selection (`Shift` snaps to 15°)
- Resize items with the handles of the selection (`Shift` keeps the
  proportions; a picture keeps them from a corner unless `Shift` is held)
- Curve lines and arrows: drag the handle in the middle of one to bend it,
  double-click it to add a bend (or on a bend to take it away), or use the
  Curve slider of the options panel
- Right-click menu, copy / cut / paste (between tabs too, and pictures or text
  from other apps) and duplicate; pictures can be dropped on the board too
- Reorder items in the stacking order (bring forward / send backward / to front / to back)
- Erase items by dragging the Eraser over them
- Clear the canvas
- Undo / redo (`Ctrl`/`Cmd`+`Z`, `Ctrl`/`Cmd`+`Shift`+`Z` or `Ctrl`/`Cmd`+`Y`)
- Support mouse and touch input
- Optional dotted grid background
- Pan & pinch-to-zoom (zoom follows the cursor / pinch center)
- Export as a PNG image: the current view, the full board, or a selected area
- [Accessible](#accessibility): usable with the keyboard alone, with a screen
  reader and without dragging; designed and tested against WCAG 2.2 AA in both
  themes
- Light and dark themes (or follow the system), restyled with CSS custom
  properties
- Translated into Czech, German, English, Spanish (with Argentinian and Latin
  American wording), French, Italian, Polish, Portuguese (with Portugal's
  wording) and Turkish
- Real-time collaboration over any channel: every change is an event that
  another board can apply
- Items from imports and peers are checked before use
- [Custom tools](https://simple-whiteboard.ludovicm67.fr/api.html#custom-tools)
  next to the built-in ones

## Accessibility

Most of what a pointer does can also be done from the keyboard, and without
a drag, and the board tells screen-reader users what is happening. The
exceptions: erasing traces a path, which only a drag can (`Delete` removes
the selection instead), as does freehand drawing unless it is traced with
the arrow keys; the keyboard selects one item at a time or all of them, not a few; and
several items turned together go by quarter turns (from the actions menu)
unless the rotation handle is dragged.

- **Keyboard-only drawing.** Pick a tool in the toolbar (one tab stop, walked
  with the arrow keys) and press `Enter` again: its shape is added in the
  middle of the view and the focus moves to the board. `Enter` on the board
  does the same with the current tool. Texts and sticky notes open for typing.
  With the pen, `Enter` starts a stroke instead: the arrow keys draw it
  (`Shift` for bigger steps, two keys together for a diagonal) and `Enter`
  or `Space` finishes it, `Escape` takes it back.
  What the keyboard selects, moves or edits is panned into view, clear of the
  panels.
- **Keyboard editing.** `Enter` and `Space` walk through the items, the arrow
  keys move the selection, `Alt`+arrow keys resize it, `Shift`+`F10` opens its
  actions menu (cut, copy, duplicate, turn, arrange, delete), and every change
  can be undone.
- **Alternatives to dragging.** A click with a shape tool adds the shape, the
  options panel's Width and Height fields resize the selection and its
  Rotation field turns a selected item to any angle (a line to any slope), its
  Curve slider bends a line or an arrow, a
  click with the move tool centres the view, "Fit to content" in the zoom list
  shows every item, and two clicks pick an area to export. (`hide-tool-options`
  hides those fields along with the panel.)
- **Announcements.** The canvas is exposed as a whiteboard application with a
  description of its shortcuts. Adding, selecting, moving, resizing, turning
  and deleting items, undo, redo, exporting an area and clearing are announced
  through a live region, in the board's language, with items named by what
  they are ("Drawing deleted"), followed by the first words of a text or a
  sticky note, or by a picture's description ("Picture: Team photo
  selected, 2 of 5"). A selected picture's options panel has an **Alt text**
  field for that description, kept in the item's optional `alt`. Host apps
  can announce their own messages with `announce(message)`.
- **Real menus and controls.** The main menu, zoom list, context menu and
  colour swatches follow the WAI-ARIA keyboard patterns; `Escape` closes the
  menus and the zoom list, and the focus lands back where it makes sense.
- **Visible and easy to grab.** Focus rings everywhere, contrast checked in
  both themes, Windows high-contrast mode, reduced motion, and resize handles
  (corners, sides, line ends) and a rotation handle that are 24 px targets
  (WCAG 2.2 target size); on an item too small for them, the resize handles
  shrink so that the item can still be dragged.

Every change is checked with [axe](https://github.com/dequelabs/axe-core)
(WCAG 2.0, 2.1 and 2.2 A and AA rules) in light and dark themes, and keyboard and screen-reader behaviour is covered by
end-to-end tests in Chromium, Firefox and WebKit.

## Usage

Install it from npm, and import it once in your JavaScript (the import
registers the `<simple-whiteboard>` element and its tools):

```sh
npm install @ludovicm67/simple-whiteboard
```

```js
import "@ludovicm67/simple-whiteboard";
```

Its dependencies (Lit, i18next, Rough.js, …) are regular npm dependencies that
your bundler resolves and shares with the rest of your app. It ships its own
TypeScript declarations (for `moduleResolution` `bundler`, `node16` or
`nodenext`); the types of the board's options and events (`Theme`,
`ConfirmOptions`, `ItemsUpdatedDetail`, …) are exported from the package root.

Without a bundler, load the standalone build instead: a single file with every
dependency included (pin a version in production):

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@ludovicm67/simple-whiteboard/dist/standalone.js"
></script>
```

Then add the `<simple-whiteboard>` element to your page and drop the default tools in
its `tools` slot:

```html
<simple-whiteboard locale="en">
  <simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>
</simple-whiteboard>
```

The element is a block that fills its container: give the container a height,
or set a `width` and a `height` on the element itself.

The main entry can be imported in Node, e.g. by a framework that renders the
page on the server; the board itself only renders in the browser. The
standalone build needs a DOM (`HTMLElement`): import it in the browser only.

### Attributes

| Attribute            | Type      | Default | Description                                                       |
| -------------------- | --------- | ------- | ---------------------------------------------------------------- |
| `locale`             | `string`  | `en`    | The UI language.                                                 |
| `dotted-background`  | `boolean` | `true`  | Render a dotted grid behind the content. Use `="false"` to hide. |
| `hide-locale-picker` | `boolean` | `false` | Hide the language picker from the menu.                          |
| `hide-tool-options`  | `boolean` | `false` | Hide the floating tool-options panel (useful for a compact/embedded board). |
| `skip-clear-confirmation` | `boolean` | `false` | Clear the board without asking for a confirmation first. |
| `theme`              | `string`  | `light` | `light`, `dark`, or `auto` to follow the system preference.      |
| `debug`              | `boolean` | `false` | Log debug information and show the pointer coordinates.          |

### Selecting several items

With the selection tool, drag on an empty part of the board to select every
item inside the rectangle, or hold `Shift` and click items to add them to the
selection (or take them out). `Ctrl`/`Cmd`+`A` selects everything. The selected
items then move, resize, nudge with the arrow keys, get deleted and are
arranged together. From code:

```js
whiteboard.setSelectedItemIds(["a", "b"]);
whiteboard.getSelectedItemIds(); // ["a", "b"]
whiteboard.getSelectedItems(); // the items, in stacking order
```

`getSelectedItemId()` and `getSelectedItem()` only return something when
exactly one item is selected.

### Rotation

Drag the round handle above the selection to turn it: a single item turns
around its centre, several items around the middle of their group. Hold
`Shift` to snap to steps of 15°. The context menu also turns the selection by
a quarter, either way.

A turned item keeps its angle in its data, in degrees clockwise, as
`rotation` (left out when it is not turned). Lines and arrows turn by moving
their ends instead. From code:

```js
whiteboard.rotateItems(["a", "b"], 90); // as one undo step
whiteboard.getItemById("a").getRotation(); // 90
```

### Context menu and shortcuts

Right-click an item (or the selection) for a menu to edit its text, cut, copy,
paste, duplicate, turn, arrange or delete it; right-click the empty board to
paste or select everything. On a touch screen, a long press opens it with
the selection or move tool. From the
keyboard, the context menu key or `Shift`+`F10` opens it. Double-clicking (or
double-tapping) a text or a sticky note edits it.

In the toolbar, `Enter` on the chosen drawing tool adds its shape in the middle
of the view and moves the focus to the board.

| Shortcut                                  | Action                                               |
| ----------------------------------------- | ---------------------------------------------------- |
| `Ctrl`/`Cmd`+`C`, `X`, `V`                | Copy, cut, paste                                     |
| `Ctrl`/`Cmd`+`D`                          | Duplicate                                            |
| `Ctrl`/`Cmd`+`]`, `Ctrl`/`Cmd`+`[`        | Bring forward, send backward                         |
| `Ctrl`/`Cmd`+`Shift`+`]`, `[`             | Bring to front, send to back                         |
| `Ctrl`/`Cmd`+`A`                          | Select everything                                    |
| `Backspace`/`Delete`                      | Delete the selection                                 |
| `Enter` or `Space` (`Shift` for previous) | Select the next, previous item                       |
| `Enter` with a drawing tool               | Add its shape in the middle of the view              |
| `Enter` with the pen                      | Start a stroke: arrow keys draw, `Enter`/`Space` end |
| Arrow keys (`Shift` for bigger steps)     | Move the selection, or pan                           |
| `Alt`+arrow keys (`Shift` for bigger steps) | Resize the selection                               |
| `Escape`                                  | Deselect, stop editing a text, cancel an area export or a drag |
| `Shift`+`F10`, context menu key           | Open the context menu                                |
| `Ctrl`/`Cmd`+wheel                        | Zoom around the pointer                              |

Copied items go to the system clipboard too, so they can be pasted into
another board, in the same page or another tab. Pasting a picture copied
elsewhere adds it to the board, and pasting text adds a text. Text fields keep
their own copy and paste. The context menu's Paste reads the system clipboard
too; the browser may ask for permission first. That menu entry is the only
part that needs a secure context (HTTPS or `localhost`): in a page served over
plain HTTP it pastes what was copied on the page, while copying, cutting and
`Ctrl`/`Cmd`+`V` still go through the system clipboard.

### Undo / redo

Every drawing, edit, move, resize, deletion and clear can be undone and redone,
either with the buttons in the footer, the keyboard (`Ctrl`/`Cmd`+`Z` to undo,
`Ctrl`/`Cmd`+`Shift`+`Z` or `Ctrl`/`Cmd`+`Y` to redo), or programmatically:

```js
whiteboard.undo();
whiteboard.redo();
whiteboard.canUndo(); // boolean
whiteboard.canRedo(); // boolean
```

A `history-changed` event (`detail: { canUndo, canRedo }`) is emitted whenever
availability changes, so a host application can keep its own controls in sync.

Undo is per user: it only reverts the changes made on this board, item by
item, never the ones applied from peers (with `sendEvent = false`, `importItem`,
`updateItem` or `clear()`). Of an item, only the fields this user changed go
back, and only those still holding what this user set: undoing a move keeps
the words a peer typed meanwhile. `importItems()` starts a fresh history; pass
`{ resetHistory: false }` when syncing with peers to keep it. Undoing a clear
brings the items back, not the view.

Peers' changes are applied in the order they arrive. Changes to different
items, or to different fields of an item, end up the same on every board;
changes that cross on the way may not: two items added at the same time are
stacked in opposite orders, and an item moved on two boards at once swaps
places. See
[Collaboration](https://simple-whiteboard.ludovicm67.fr/api.html#collab) for
how to keep boards exactly in step when that matters.

### Items from elsewhere

Items imported or received from a peer are checked before use: one whose data
does not fit its tool (a coordinate that is not a number, a shape beyond
±1,000,000 units, a stroke zigzagging thousands of times, …) is skipped with a
console error. A board holds at most 10,000 items: further items are skipped
(with a console warning), and `importItems()` refuses a longer list as a whole.
Pictures are only loaded from image `data:` URLs (PNG, JPEG, GIF or WebP; the
picture tool stores these) and `blob:` URLs holding such an image; any other
`src` is shown as a placeholder, so a shared board cannot make its viewers'
browsers fetch other addresses.

### Theming

The look can be tweaked with CSS custom properties, for example:

```css
simple-whiteboard {
  --sw-accent: #7c3aed;
}
```

A dark theme is built in: set `theme="dark"`, or `theme="auto"` to follow the
system preference. On it, the drawings are shown with their lightness inverted
(black ink turns light, colours keep their hue); the items keep their own
colours, so exports stay light and each viewer sees their own theme. Pictures
and sticky notes are shown as they are. To retheme the dark variant, set the
tokens on `simple-whiteboard[theme="dark"]` (and in a
`prefers-color-scheme: dark` media query for `theme="auto"`); a token set on
`simple-whiteboard` alone applies to both themes.

### Custom tools

Tools are custom elements slotted next to the built-in ones. A tool draws its
own kind of item, gets a toolbar button, and can opt into the options panel,
resizing, rotation, pasting and drawing from the keyboard. See
[Custom tools](https://simple-whiteboard.ludovicm67.fr/api.html#custom-tools)
in the docs for a complete example.

## Performance

The whiteboard is designed to stay light on the CPU:

- redraws are coalesced with `requestAnimationFrame`, so many updates in the
  same frame only trigger a single render;
- items that are outside the visible viewport are skipped (viewport culling),
  selected ones included;
- items are found by id through a map, so moving, deleting or undoing
  thousands of items at once stays quick;
- the undo history keeps the state of each item it changed, shared between
  steps: a picture moved many times is not copied for each move;
- the dotted background only computes and draws the dots that are visible;
- shapes are built once and reused on every frame until they change, instead of
  being rebuilt on each pan or zoom.

## Development

Development needs Node.js 22.18 or later, which runs the TypeScript unit tests
as they are.

```sh
npm install        # install the dependencies
npm run dev        # start the dev server
npm test           # run the unit tests (Node's built-in test runner)
npm run test:e2e   # run the Playwright end-to-end tests
npm run typecheck  # type-check src/, and the tests and configs
npm run build      # type-check and build the library -> dist/
npm run check:types # type-check dist/'s declarations as an app would (after build)
npm run build:site # build the marketing site      -> dist-site/
```

There are two layers of tests: fast **unit tests** for the pure `lib`/controller
modules (`npm test`), and **end-to-end tests** under `e2e/` that drive the real
component in a browser — drawing, editing, undo/redo, export, the menu, i18n,
cross-tab sync and the site pages (`npm run test:e2e`, which starts the dev
server automatically). They run in Chromium, Firefox and WebKit; the first run
needs the browsers (`npx playwright install chromium firefox webkit`), and
`npm run test:e2e -- --project=chromium` runs a single one. The tests of the
built package (`e2e/dist.spec.ts`) are skipped until `npm run build` has run.

The dev server serves four pages:

| Page        | Description                                     |
| ----------- | ----------------------------------------------- |
| `/`         | Landing page (`index.html`)                     |
| `/app.html` | The interactive whiteboard demo                 |
| `/api.html` | API reference (attributes, methods, events, …)  |
| `/404.html` | Not-found page (served by GitHub Pages)         |

Site assets live in `public/` (favicons, `robots.txt`); `sitemap.xml` is
generated at build time, taking each page's `lastmod` from its last git commit.
None of them are copied into the published package.

There are two separate build outputs:

- `npm run build` produces **`dist/`** — the library only: `index.js` (its
  dependencies left as imports, for bundlers), `standalone.js` (everything in
  one file, for a `<script>` tag), a source map and the TypeScript
  declarations. This is what gets published to npm
  (`files: ["dist"]`); it contains no HTML.
- `npm run build:site` produces **`dist-site/`** — the four pages above,
  bundled for hosting (this is what the GitHub Pages workflow deploys).

### WebMCP (demo page)

The demo page (`/app.html`) exposes the board to AI agents running in the
browser through [WebMCP](https://webmachinelearning.github.io/webmcp/), in
browsers that support it (Chrome or Edge 146+ with
`chrome://flags/#enable-webmcp-testing`, or the origin trial from Chrome 149).
An agent can list the tools and how to draw with them, read the board, take a
PNG snapshot of a region, add, update and remove items, draw diagrams and grids,
and wait for the user to draw. The code lives in `src/demo/` and is **demo
only**: it is not part of the published package, and does nothing in browsers
without WebMCP. The footer says when the tools are registered.

## Used Technologies

- [LitElement](https://lit.dev/) - A simple base class for creating fast, lightweight web components.
- [TypeScript](https://www.typescriptlang.org/) - A typed superset of JavaScript that compiles to plain JavaScript.
- [Rough.js](https://roughjs.com/) - A small graphics library that lets you draw in a sketchy, hand-drawn-like, style.
- [Perfect Freehand](https://github.com/steveruizok/perfect-freehand) - A tiny library for rendering perfect freehand lines.
- [Lucide Icons](https://lucide.dev/) - Beautiful & consistent icons.

## License

Simple Whiteboard is licensed under the [MIT License](./LICENSE).

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard.svg?type=large)](https://app.fossa.com/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard?ref=badge_large)
