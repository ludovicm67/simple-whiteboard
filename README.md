# Simple Whiteboard

[![NPM](https://badge.fury.io/js/@ludovicm67%2Fsimple-whiteboard.svg)](https://npm.im/@ludovicm67/simple-whiteboard)
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard?ref=badge_shield)

**[Home](https://simple-whiteboard.ludovicm67.fr/)** · **[Docs](https://simple-whiteboard.ludovicm67.fr/api.html)** · **[Demo](https://simple-whiteboard.ludovicm67.fr/app.html)**

Simple Whiteboard is a simple web-based whiteboard application that allows users to draw on a canvas.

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
- Right-click menu, copy / cut / paste (between tabs too, and pictures or text
  from other apps) and duplicate
- Reorder items in the stacking order (bring forward / send backward / to front / to back)
- Erase items by dragging the Eraser over them
- Clear the canvas
- Undo / redo (`Ctrl`/`Cmd`+`Z`, `Ctrl`/`Cmd`+`Shift`+`Z`)
- Support mouse and touch input
- Optional dotted grid background
- Pan & pinch-to-zoom (zoom follows the cursor / pinch center)
- Export as a PNG image: the current view, the full board, or a selected area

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
your bundler resolves and shares with the rest of your app.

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
paste or select everything. From the keyboard, the context menu key or `Shift`+`F10`
opens it. Double-clicking a text or a sticky note edits it.

| Shortcut                                  | Action                                               |
| ----------------------------------------- | ---------------------------------------------------- |
| `Ctrl`/`Cmd`+`C`, `X`, `V`                | Copy, cut, paste                                     |
| `Ctrl`/`Cmd`+`D`                          | Duplicate                                            |
| `Ctrl`/`Cmd`+`]`, `Ctrl`/`Cmd`+`[`        | Bring forward, send backward                         |
| `Ctrl`/`Cmd`+`Shift`+`]`, `[`             | Bring to front, send to back                         |
| `Ctrl`/`Cmd`+`A`                          | Select everything                                    |
| `Backspace`/`Delete`                      | Delete the selection                                 |
| `Enter` or `Space` (`Shift` for previous) | Select the next, previous item                       |
| Arrow keys (`Shift` for bigger steps)     | Move the selection, or pan                           |
| `Escape`                                  | Deselect, stop editing a text, cancel an area export |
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
either with the toolbar buttons, the keyboard (`Ctrl`/`Cmd`+`Z` to undo,
`Ctrl`/`Cmd`+`Shift`+`Z` or `Ctrl`+`Y` to redo), or programmatically:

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
`updateItem` or `clear()`). `importItems()` starts a fresh history; pass
`{ resetHistory: false }` when syncing with peers to keep it.

### Items from elsewhere

Items imported or received from a peer are checked before use: one whose data
does not fit its tool (a coordinate that is not a number, a shape beyond
±1,000,000 units, …) is skipped with a console error. Pictures are only loaded
from image `data:` URLs and `blob:` URLs, which is what the picture tool
stores; any other `src` is shown as a placeholder, so a shared board cannot
make its viewers' browsers fetch other addresses.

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
`prefers-color-scheme: dark` media query for `theme="auto"`).

## Performance

The whiteboard is designed to stay light on the CPU:

- redraws are coalesced with `requestAnimationFrame`, so many updates in the
  same frame only trigger a single render;
- items that are outside the visible viewport are skipped (viewport culling);
- the dotted background only computes and draws the dots that are visible.
- shapes are built once and reused on every frame until they change, instead of
  being rebuilt on each pan or zoom.

## Development

```sh
npm install        # install the dependencies
npm run dev        # start the dev server
npm test           # run the unit tests (Node's built-in test runner)
npm run test:e2e   # run the Playwright end-to-end tests
npm run typecheck  # type-check src/, and the tests and configs
npm run build      # type-check and build the library -> dist/
npm run build:site # build the marketing site      -> dist-site/
```

There are two layers of tests: fast **unit tests** for the pure `lib`/controller
modules (`npm test`), and **end-to-end tests** under `e2e/` that drive the real
component in a browser — drawing, editing, undo/redo, export, the menu, i18n,
cross-tab sync and the site pages (`npm run test:e2e`, which starts the dev
server automatically). They run in Chromium, Firefox and WebKit; the first run
needs the browsers (`npx playwright install chromium firefox webkit`), and
`npm run test:e2e -- --project=chromium` runs a single one.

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

## Used Technologies

- [LitElement](https://lit.dev/) - A simple base class for creating fast, lightweight web components.
- [TypeScript](https://www.typescriptlang.org/) - A typed superset of JavaScript that compiles to plain JavaScript.
- [Rough.js](https://roughjs.com/) - A small graphics library that lets you draw in a sketchy, hand-drawn-like, style.
- [Perfect Freehand](https://github.com/steveruizok/perfect-freehand) - A tiny library for rendering perfect freehand lines.
- [Lucide Icons](https://lucide.dev/) - Beautiful & consistent icons.

## License

Simple Whiteboard is licensed under the [MIT License](./LICENSE).

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard.svg?type=large)](https://app.fossa.com/projects/git%2Bgithub.com%2Fludovicm67%2Fsimple-whiteboard?ref=badge_large)
