import { LitElement, PropertyDeclaration, PropertyValues, html } from "lit";
import { property, state } from "lit/decorators.js";
import { I18nContext } from "./lib/locales";
import { WhiteboardTool } from "./lib/tool";
import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "./lib/item";
import { DrawingContext, Point, BoundingRect } from "./lib/types";
import { CoordsContext } from "./lib/coords";
import { clamp, pointsBounds } from "./lib/geometry";
import { CanvasPngExportOptions } from "./lib/canvasExport";
import { HistoryController } from "./controllers/history";
import { ExportController } from "./controllers/export";
import { CanvasRenderer } from "./controllers/renderer";
import { PointerInputController } from "./controllers/input";
import { ViewportController } from "./controllers/viewport";
import { ConfirmController, type ConfirmOptions } from "./controllers/confirm";
import { KeyboardController } from "./controllers/keyboard";
import { ToolbarController } from "./controllers/toolbar";
import { ThemeController } from "./controllers/theme";
import type { Theme } from "./lib/theme";
import type { PictureTool } from "./tools/picture/tool";
import { renderFooterTools } from "./render/footer";
import { renderToolsOptions } from "./render/toolOptions";
import {
  ItemStore,
  type ItemInput,
  type ItemUpdate,
} from "./controllers/items";
import { arrangeOrder, type Placement } from "./lib/arrange";
import { topmostItemAt } from "./lib/hitTest";
import { groupBox, turnItemsWithinWorld } from "./lib/group";
import { normalizeDegrees } from "./lib/rotation";
import { clearArea, panToReveal, type ViewRect } from "./lib/clearArea";
import { ClipboardController } from "./controllers/clipboard";
import { ContextMenuController } from "./controllers/contextMenu";
import { HIT_TOLERANCE, RESIZE_HANDLE_HIT_SIZE } from "./lib/canvas";
import { clientToElement, isApple, defineElement } from "./lib/dom";
import { MAX_COORDINATE } from "./lib/validate";
import { styles } from "./styles";

import "./components/menu";

@defineElement("simple-whiteboard")
export class SimpleWhiteboard extends LitElement {
  @property({ type: Boolean })
  debug = false;

  @property({ type: Boolean, attribute: "hide-locale-picker" })
  hideLocalePicker = false;

  @property()
  locale: string = "en";

  /**
   * Whether to render a dotted grid behind the content.
   *
   * Enabled by default. It can be disabled declaratively with
   * `dotted-background="false"`, or programmatically by setting the
   * `dottedBackground` property to `false`.
   */
  @property({
    attribute: "dotted-background",
    converter: {
      // A missing attribute keeps the default (enabled). Any present value
      // other than "false" enables it, so `dotted-background` on its own still
      // works; only `dotted-background="false"` disables it.
      fromAttribute: (value: string | null) => value !== "false",
      toAttribute: (value: boolean) => (value ? "" : "false"),
    },
  })
  dottedBackground = true;

  /**
   * Whether to hide the floating tool-options panel.
   *
   * The panel is drawn over the top-left of the canvas, which is fine for a
   * full-size board but gets in the way of a small, embedded one. Set
   * `hide-tool-options` to hide it; the tools themselves keep working (you just
   * lose the per-tool controls such as color and size). It also hides the
   * Width, Height and Rotation fields of a selection, the way to resize and
   * turn items without dragging a handle: keep it off where that matters.
   */
  @property({ type: Boolean, attribute: "hide-tool-options" })
  hideToolOptions = false;

  /**
   * Whether to clear the board straight away instead of asking first.
   *
   * Clearing throws away every item, so by default the clear tool asks for a
   * confirmation. Set `skip-clear-confirmation` when the surrounding app has
   * its own safeguards (or its own confirmation) and the extra dialog is only
   * in the way. Clearing stays undoable either way.
   */
  @property({ type: Boolean, attribute: "skip-clear-confirmation" })
  skipClearConfirmation = false;

  /**
   * The colour theme: `light` (the default), `dark`, or `auto` to follow
   * the system preference.
   *
   * On the dark theme the drawings are shown with their lightness inverted
   * (black ink turns light, colours keep their hue), but the items keep the
   * colours they were given: exports stay light, and other people on the same
   * board see their own theme. Pictures and sticky notes are shown as they are.
   */
  @property({ reflect: true })
  theme: Theme = "light";

  /**
   * Whether the element is connected to a document. Not reactive on purpose:
   * the template must survive being detached and attached again (moved in the
   * page, or put away by a tab panel), or the canvas would be replaced by a
   * new one while the board kept drawing on the old one.
   */
  isReady: boolean = false;

  @state()
  private cursor: string = "default";

  private i18nContext: I18nContext = new I18nContext();
  private coordsContext: CoordsContext = new CoordsContext();

  private mouseCoords: Point = { x: 0, y: 0 };

  // Resize handle currently under the pointer, highlighted by the renderer.
  private hoveredResizeHandle: string | null = null;

  private canvas?: HTMLCanvasElement;

  // Pointer input: mouse/touch/wheel/pan/pinch. See `controllers/input.ts`.
  private readonly input = new PointerInputController(this);

  // Canvas rendering + rAF-coalesced redraws. See `controllers/renderer.ts`.
  private readonly renderer = new CanvasRenderer(this);

  // PNG export beyond the current view (full board / selected area), including
  // the area-selection gesture. See `controllers/export.ts`.
  private readonly exporter = new ExportController(this);

  // Undo/redo history: per-user, item by item. See `controllers/history.ts`.
  // Its host is a small adapter rather than the board itself, so the methods
  // it needs to put items back (`putItem`) stay out of the public API.
  private readonly history = new HistoryController({
    getOrder: () => this.store.getOrder(),
    getItemState: (itemId) => this.store.getItemState(itemId),
    putItem: (item, index) => this.store.putItem(item, index) !== null,
    patchItem: (itemId, updates) =>
      this.store.partialUpdateItems([{ itemId, updates }], true, true).length > 0,
    isBlank: (item) => this.store.isBlank(item),
    removeItemById: (itemId, sendEvent) =>
      this.store.removeItemById(itemId, sendEvent),
    applyItemsOrder: (orderIds, sendEvent) =>
      this.store.applyItemsOrder(orderIds, sendEvent),
    draw: () => this.draw(),
    requestUpdate: () => this.requestUpdate(),
    dispatchEvent: (event) => this.dispatchEvent(event),
  });

  // The data model: items, selection and hover. See `controllers/items.ts`.
  private readonly store = new ItemStore(this);

  constructor() {
    super();
    // Every local change emits this event (remote ones do not): until it is
    // recorded as a step, it can already be undone.
    this.addEventListener("items-updated", () => this.history.noteChange());
  }

  // Canvas size and pixel ratio. See `controllers/viewport.ts`.
  private readonly viewport = new ViewportController(this, {
    getCanvas: () => this.canvas,
    getCoordsContext: () => this.coordsContext,
    resized: (cleared) => {
      this.contextMenu.close(false);
      this.toolbar.updateOverflow();
      // A cleared canvas is redrawn right away: resize observers run after
      // this frame's animation callbacks, so a scheduled redraw would leave it
      // blank for a frame.
      if (cleared) {
        this.flushDraw();
      } else {
        this.draw();
      }
    },
  });

  // The confirmation dialog. See `confirm()` and `controllers/confirm.ts`.
  private readonly confirmation = new ConfirmController(this);

  // Keyboard shortcuts and the live region. See `controllers/keyboard.ts`.
  private readonly keyboard = new KeyboardController(this, {
    isConfirmOpen: () => this.confirmation.isOpen,
    isSelectingArea: () => this.exporter.isSelectingArea,
    cancelAreaExport: () => this.exporter.cancelAreaExport(),
    exportAreaFromKeyboard: () => {
      const size = this.getViewSize();
      this.exporter.exportArea(
        groupBox(this.getSelectedItems()) ??
          this.coordsContext.getVisibleWorldRect(size.width, size.height)
      );
    },
    openContextMenu: () => this.contextMenu.openFromKeyboard(),
    expectClipboardEvent: (kind) => this.clipboard.expect(kind),
  });

  // Copy, cut, paste and duplicate. See `controllers/clipboard.ts`.
  private readonly clipboard = new ClipboardController(this, {
    getTools: () => this.registeredTools,
    announce: (message) => this.keyboard.announce(message),
    isBlocked: () => this.confirmation.isOpen || this.contextMenu.isOpen,
  });

  // The right-click menu. See `controllers/contextMenu.ts`.
  private readonly contextMenu = new ContextMenuController(this, {
    selectAll: () => this.keyboard.selectAll(),
    duplicateSelection: () => this.keyboard.duplicateSelection(),
    removeItems: (items) => this.keyboard.removeItems(items),
    announce: (message) => this.keyboard.announce(message),
  });

  // Which theme is in use, for the canvas. See `controllers/theme.ts`.
  private readonly themeState = new ThemeController(this);

  // The toolbar of tool buttons. See `controllers/toolbar.ts`.
  private readonly toolbar = new ToolbarController(this, {
    getTools: () => this.registeredTools,
    drawWithKeyboard: () => this.keyboard.drawWithKeyboard(),
  });

  // `true` between a drawing start and end (a pointer interaction). Item changes
  // during an interaction are committed once, at the end, as a single step.
  private interacting = false;
  // How many `batch()` calls are running: `interacting` is set during them
  // too, but they are no gesture.
  private batching = 0;
  // The tool the current interaction started with: the text and sticky note
  // tools hand over to the default one as soon as they add their item. The
  // rest of the gesture still goes to it. `null` while that tool starts or
  // ends it: a tool switch it makes then is its own, not another tool picked
  // mid-gesture.
  private interactionTool: string | null = null;

  // Bound event handlers, kept as stable references so they can actually be
  // removed again on disconnect.
  private readonly onVisibilityChange = () => this.handleVisibilityChange();
  private readonly onLanguageChanged = (lang: string) => {
    this.locale = lang;
    if (this.debug) {
      console.log("Language changed event", lang);
    }
    this.requestUpdate();
  };

  @state() private registeredTools: Map<
    string,
    WhiteboardTool<WhiteboardItem<WhiteboardItemType>>
  > = new Map();

  @state() private currentTool: string = "";
  @state() private previousTool: string = "";
  // Whether the tool elements in the board at its first render have
  // registered (`ready` has fired). Until then, `setCurrentTool()` only
  // remembers the tool asked for, in `pendingTool`.
  private toolsRegistered = false;
  private pendingTool = "";

  static styles = styles;

  protected firstUpdated(): void {
    this.canvas = this.shadowRoot?.querySelector("canvas") || undefined;
    if (!this.canvas) {
      throw new Error("Canvas not found");
    }
    // Ensure a 2D context is available (the renderer derives it from the canvas).
    if (!this.canvas.getContext("2d")) {
      throw new Error("Canvas context not found");
    }
    this.handleResize();
    this.viewport.observe();

    // Establish the initial history baseline (usually an empty board).
    this.history.reset();

    // `ready` waits for the tool elements, so that items can be imported in
    // its listener; the tool asked for (or the default one) is active by then.
    void this.whenToolsRegistered().then(() => {
      this.toolsRegistered = true;
      if (this.pendingTool) {
        this.setCurrentTool(this.pendingTool);
      }
      this.selectDefaultTool();
      this.dispatchEvent(
        new CustomEvent("ready", { detail: { status: "ready" } })
      );
    });
  }

  /**
   * Wait until the tool elements in the board have registered. They do as
   * soon as they are connected and defined, which can be later than the board
   * (a separate module), and some are only rendered by another element
   * (`simple-whiteboard--tool-defaults`): wait for each element in the tools
   * slot to be defined, and for each element's first render, until no new
   * element shows up. An element still undefined after 10 seconds (a typo, a
   * script that failed) is left out, with a warning; defined later, it
   * registers then.
   */
  private async whenToolsRegistered(): Promise<void> {
    const late = new Promise((resolve) => setTimeout(resolve, 1e4));
    let count = -1;
    let elements;
    while ((elements = this.querySelectorAll("*")).length !== count) {
      count = elements.length;
      await Promise.allSettled(
        [...elements].map(async (el) => {
          if (el.slot === "tools") {
            await Promise.race([customElements.whenDefined(el.localName), late]);
          }
          await (el as { updateComplete?: unknown }).updateComplete;
        })
      );
    }
    for (const el of this.querySelectorAll('[slot="tools"]:not(:defined)')) {
      console.warn(`simple-whiteboard: ${el.localName} is not defined.`);
    }
  }

  /** Activate the default tool when no registered tool is active. */
  private selectDefaultTool(): void {
    const tools = this.registeredTools;
    const name = this.getDefaultToolName();
    if (!tools.has(this.currentTool) && tools.has(name)) {
      this.setCurrentTool(name);
    }
  }

  // Whether the focus was in the options panel before this render.
  private focusInPanel = false;

  protected willUpdate(): void {
    this.focusInPanel = !!this.shadowRoot?.activeElement?.closest(
      ".tools-options"
    );
  }

  protected updated(changedProperties: PropertyValues): void {
    // The focused control went with the panel's content (its item was
    // deleted, cut or undone, a picture was inserted): the focus goes to the
    // board, rather than being dropped to the page.
    if (this.focusInPanel && !this.shadowRoot?.activeElement) {
      this.canvas?.focus({ preventScroll: true });
    }

    // The dotted background is drawn on the canvas, not via the Lit template, so
    // we need to trigger a redraw ourselves when the property changes.
    // The same goes for the theme: the drawings are recoloured on the canvas.
    if (
      changedProperties.has("dottedBackground") ||
      changedProperties.has("theme")
    ) {
      this.draw();
    }
  }

  /**
   * Match the canvas backing store to its displayed size and the screen's
   * pixel ratio, and keep the view centred.
   *
   * @internal
   */
  handleResize() {
    this.viewport.resize();
  }

  /**
   * Size of the drawing surface, in CSS pixels. This is the coordinate space
   * the canvas is drawn in (`getCanvasElement().width` is in device pixels).
   */
  public getViewSize(): { width: number; height: number } {
    return { width: this.viewport.width, height: this.viewport.height };
  }

  /**
   * How many device pixels the canvas has per CSS pixel.
   */
  public getPixelRatio(): number {
    return this.viewport.ratio;
  }

  /** @internal */
  handleVisibilityChange() {
    if (!this.canvas) {
      return;
    }

    this.draw();
  }

  /** @internal */
  getBoundingRect(
    item: WhiteboardItem<WhiteboardItemType>,
  ): { x: number; y: number; width: number; height: number } | null {
    return item.getBounds();
  }

  /** @internal */
  drawItemBox(
    context: CanvasRenderingContext2D,
    item: WhiteboardItem<WhiteboardItemType>,
    boxColor?: string,
    isResizable = false,
  ): void {
    this.renderer.drawItemBox(context, item, boxColor, isResizable);
  }

  /** @internal */
  generateDrawingContext(): DrawingContext {
    return this.renderer.generateDrawingContext();
  }

  /**
   * Request a redraw of the canvas.
   *
   * Redraws are coalesced using `requestAnimationFrame`: calling this many
   * times within the same frame results in a single render. This keeps CPU
   * usage low during intensive interactions such as drawing or panning.
   */
  public draw(): void {
    this.renderer.draw();
  }

  /**
   * Force a synchronous redraw, cancelling any pending scheduled one.
   * Used when the canvas pixels need to be up-to-date immediately (e.g. before
   * exporting the canvas as an image).
   */
  private flushDraw(): void {
    this.renderer.flush();
  }

  /**
   * Draw the transient overlays on top of the rendered items and boxes: the
   * active tool's overlay (e.g. the eraser cursor) and, while picking an area
   * to export, the selection marquee. Called by the renderer; never exported.
   *
   * @internal
   */
  drawOverlays(
    drawingContext: DrawingContext,
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    const activeTool = this.registeredTools.get(this.currentTool);
    activeTool?.drawOverlay(drawingContext);
    this.keyboard.drawStrokeTip(drawingContext);
    this.exporter.drawMarquee(context, width, height);
  }

  /**
   * Ask the user to confirm an action, in a modal dialog rendered inside the
   * whiteboard. Tools use it before doing something destructive.
   *
   * @param options The wording of the dialog. The buttons say "OK" and
   * "Cancel" (in the board's language) unless given.
   * @returns A promise resolving to `true` when confirmed, `false` when the
   * user cancelled (including with Escape or by dismissing the dialog), or
   * when the board is not, or no longer, in the page.
   */
  public confirm({
    confirmLabel = "OK",
    cancelLabel = this.i18nContext.t("clear-confirm-cancel"),
    ...options
  }: ConfirmOptions): Promise<boolean> {
    return this.confirmation.ask({ ...options, confirmLabel, cancelLabel });
  }

  /** @internal */
  handleKeyDown(e: KeyboardEvent) {
    this.keyboard.handleKeyDown(e);
  }

  connectedCallback(): void {
    this.isReady = true;
    const i18n = this.i18nContext.getInstance();
    i18n.on("languageChanged", this.onLanguageChanged);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    // The keyboard and viewport controllers start listening again (keys, size)
    // in their `hostConnected`.
    super.connectedCallback();
  }

  disconnectedCallback(): void {
    this.isReady = false;
    const i18n = this.i18nContext.getInstance();
    // Only remove our own listener: the i18next instance may be shared.
    i18n.off("languageChanged", this.onLanguageChanged);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);

    // The controllers clean up after themselves in `hostDisconnected`: the
    // input controller ends any in-progress pan, the keyboard and viewport
    // controllers stop listening.

    // A drag cut short by detaching never gets its pointer release: end it now,
    // so what was drawn so far is recorded as one undo step.
    if (this.interacting) {
      this.handleDrawingEnd();
    }

    // Cancel any pending redraw so we do not run after being detached.
    this.renderer.cancel();
    super.disconnectedCallback();
  }

  handleDrawingStart(x: number, y: number) {
    const name = this.currentTool;
    const tool = this.registeredTools.get(name);
    if (!tool) {
      return;
    }
    // Flush any pending change (e.g. text being typed) as its own history step
    // before starting a new interaction.
    this.commitHistory();
    this.interacting = true;
    tool.handleDrawingStart(x, y);
    this.interactionTool = name;
    this.draw();
  }

  /**
   * The pointer moved: during a gesture, the tool that started it follows;
   * otherwise the current tool (to show what is under the pointer).
   *
   * @param x The x-coordinate, in CSS pixels of the canvas.
   * @param y The y-coordinate, in CSS pixels of the canvas.
   * @param e The mouse event, given to the tool's `handleMouseMove()`.
   */
  handleDrawingMove(x: number, y: number, e?: MouseEvent) {
    const { x: mouseX, y: mouseY } = this.coordsContext.convertFromCanvas(x, y);
    this.mouseCoords = { x: mouseX, y: mouseY };
    const tool = this.registeredTools.get(
      this.interactionTool ?? this.currentTool
    );
    if (!tool) {
      return;
    }
    tool.handleDrawingMove(x, y);
    if (e) {
      tool.handleMouseMove(e);
    }
    this.draw();
  }

  handleDrawingEnd() {
    const name = this.interactionTool;
    if (!this.interacting) {
      return;
    }
    this.interactionTool = null;
    this.registeredTools.get(name!)?.handleDrawingEnd();
    this.interacting = false;
    this.draw();
    // Record the whole interaction (draw / drag / resize) as a single step.
    this.commitHistory();
  }

  /**
   * End a gesture that turned out not to be a drawing (a second finger made
   * it a pinch, a long press opened the context menu, Escape took it back):
   * the tool that started it takes back what it started, and whatever the
   * gesture still changed on the board (an item added, moved or erased) is
   * put back as it was, with that tool chosen again.
   */
  handleDrawingCancel() {
    const started = this.interactionTool!;
    if (!this.interacting) {
      return;
    }
    this.interactionTool = null;
    this.registeredTools.get(started)?.handleDrawingCancel();
    this.interacting = false;
    this.history.revertPending();
    if (this.currentTool !== started) {
      this.setCurrentTool(started);
    }
    this.draw();
  }

  // --- Pointer input ---------------------------------------------------------
  //
  // The gesture logic (mouse drawing, middle-click pan, touch pan/pinch, wheel)
  // lives in `PointerInputController`. These handlers are bound in the template;
  // they route the "export selected area" marquee (which owns the exporter) and
  // otherwise delegate to the input controller.

  /**
   * Capture the mouse (or stylus, which also sends mouse events) for the whole
   * gesture, so its `mousemove`/`mouseup` keep reaching the canvas when the
   * pointer is released over the toolbar, the options panel or outside the
   * board, instead of leaving a drag stuck.
   *
   * @internal
   */
  handlePointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" || e.pointerType === "pen") {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    }
  }

  /** @internal */
  handleMouseDown(e: MouseEvent) {
    if (this.exporter.isSelectingArea) {
      if (e.button === 0) {
        this.exporter.pointerDown(e.offsetX, e.offsetY);
      }
      return;
    }
    this.input.mouseDown(e);
  }

  /** @internal */
  handleMouseMove(e: MouseEvent) {
    if (this.exporter.isSelectingArea) {
      this.exporter.pointerMove(e.offsetX, e.offsetY);
      return;
    }
    this.input.mouseMove(e);
  }

  /** @internal */
  handleMouseUp(e: MouseEvent) {
    if (this.exporter.isSelectingArea) {
      // Only the main button picks corners, as it does on the way down.
      if (e.button === 0) {
        this.exporter.pointerUp();
      }
      return;
    }
    this.input.mouseUp(e);
  }

  // While picking an area to export, one finger picks it, and two pan and
  // zoom the view as usual (to reach a far corner).

  /** @internal */
  handleTouchStart(e: TouchEvent) {
    if (this.isPickingAreaByTouch(e)) {
      this.exportAreaTouch(e, (x, y) => this.exporter.pointerDown(x, y));
      return;
    }
    this.input.touchStart(e);
  }

  /** @internal */
  handleTouchMove(e: TouchEvent) {
    if (this.isPickingAreaByTouch(e)) {
      this.exportAreaTouch(e, (x, y) => this.exporter.pointerMove(x, y));
      return;
    }
    this.input.touchMove(e);
  }

  /** @internal */
  handleTouchEnd(e: TouchEvent) {
    if (this.isPickingAreaByTouch(e)) {
      this.exporter.pointerUp();
      return;
    }
    this.input.touchEnd(e);
  }

  /** Whether a touch picks the area to export, rather than a pinch. */
  private isPickingAreaByTouch(e: TouchEvent): boolean {
    return (
      this.exporter.isSelectingArea &&
      !this.input.pinching &&
      !e.targetTouches[1]
    );
  }

  /** @internal */
  handleTouchCancel(e: TouchEvent) {
    this.input.touchEnd(e);
  }

  /** @internal */
  handleWheel(e: WheelEvent) {
    this.contextMenu.close(false);
    this.input.wheel(e);
  }

  /**
   * A right-click (or, with the selection or move tool, a long press) on the
   * canvas opens the context menu instead of the browser's own. Not during a
   * drag: a right-click then does nothing. Nor when the menu is open: a press elsewhere would have closed
   * it first, so the menu key opened it, and its own event (on Windows)
   * leaves it, and the selection, as they are.
   *
   * @internal
   */
  handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    if (
      this.exporter.isSelectingArea ||
      this.interacting ||
      this.contextMenu.isOpen
    ) {
      return;
    }
    this.contextMenu.openAtPointer(e.offsetX, e.offsetY);
  }

  /**
   * Double-clicking (or double-tapping) with the selection tool reshapes an
   * item that does something with it (a line adds a bend, or takes one
   * away: see `doubleClickOperation()`), as one undo step, or else edits it
   * (a text, a sticky note).
   *
   * @internal
   */
  handleDoubleClick(e: MouseEvent) {
    if (
      this.exporter.isSelectingArea ||
      this.currentTool !== this.getDefaultToolName()
    ) {
      return;
    }
    const { x, y } = this.coordsContext.convertFromCanvas(e.offsetX, e.offsetY);
    const item = this.getItemAt(x, y);
    // The selected item first: its handles can stick out of its line.
    const tolerance = RESIZE_HANDLE_HIT_SIZE / 2 / this.coordsContext.getZoom();
    for (const target of [this.getSelectedItem(), item]) {
      const local = target?.toLocal(x, y);
      const update =
        local && target!.doubleClickOperation(local.x, local.y, tolerance);
      if (update) {
        const id = target!.getId();
        this.batch(() => this.partialItemUpdateById(id, update, true));
        this.setSelectedItemId(id);
        return;
      }
    }
    if (item) {
      this.editItem(item.getId());
    }
  }

  /**
   * Files dropped on the board are given to the tools that take pasted ones
   * (a picture is added where it is dropped), rather than opened by the
   * browser in place of the page.
   *
   * @param e The `dragover` event (which only accepts the drop), or `drop`.
   */
  private handleDrop(e: DragEvent) {
    const data = e.dataTransfer;
    if (!this.canvas || !data?.types.includes("Files")) {
      return;
    }
    e.preventDefault();
    if (e.type === "drop") {
      const point = clientToElement(this.canvas, e.clientX, e.clientY);
      const at = this.coordsContext.convertFromCanvas(point.x, point.y);
      const files = [...data.files];
      [...this.registeredTools.values()].some((tool) =>
        tool.pasteFiles(files, at)
      );
    }
  }

  /**
   * Route a one-finger touch to the export-area marquee, in canvas-relative
   * coordinates.
   */
  private exportAreaTouch(
    e: TouchEvent,
    apply: (x: number, y: number) => void,
  ): void {
    const touch = e.targetTouches[0];
    if (!touch || !this.canvas) {
      return;
    }
    e.preventDefault();
    const point = clientToElement(this.canvas, touch.clientX, touch.clientY);
    apply(point.x, point.y);
  }

  /**
   * Register a tool.
   *
   * @param tool The tool to register.
   */
  public registerTool(
    tool: WhiteboardTool<WhiteboardItem<WhiteboardItemType>>,
  ): void {
    if (!tool || !tool.getName) {
      throw new Error("Invalid tool");
    }

    const toolName = tool.getName();
    this.registeredTools.set(toolName, tool);
    if (this.toolsRegistered) {
      this.selectDefaultTool();
    }
    this.draw();
    this.requestUpdate();

    // Just send an event saying that a tool was registered
    const toolRegistered = new CustomEvent("tool-registered", {
      detail: {
        name: toolName,
      },
    });
    this.dispatchEvent(toolRegistered);
  }

  /**
   * Remove a tool added with `registerTool()`, as a tool element does when it
   * is taken out of the board. When it was the active tool, the default tool
   * takes over. The items it drew stay on the board.
   *
   * @param tool The tool to remove; nothing happens when it is not the one
   * registered under its name.
   */
  public unregisterTool(
    tool: WhiteboardTool<WhiteboardItem<WhiteboardItemType>>,
  ): void {
    const name = tool.getName();
    if (this.registeredTools.get(name) !== tool) {
      return;
    }
    if (this.currentTool === name) {
      tool.onToolUnselected();
      this.currentTool = "";
    }
    this.registeredTools.delete(name);
    this.selectDefaultTool();
    this.draw();
    this.requestUpdate();
  }

  requestUpdate(
    name?: PropertyKey | undefined,
    oldValue?: unknown,
    options?: PropertyDeclaration<unknown, unknown> | undefined,
  ): void {
    if (this.debug) {
      console.log("Request update", name, oldValue, options);
    }

    // Make sure to update the locale in the i18n context if the 'locale' property changes
    if (name === "locale" && this.i18nContext && this.locale !== oldValue) {
      // A removed attribute leaves `null`: back to English.
      this.i18nContext.setLocale(this.locale || "en");
    }

    super.requestUpdate(name, oldValue, options);
  }

  /**
   * Remove every item without emitting an event or recording an undo step:
   * the same as `clear()`, kept for compatibility. Not part of the API: use
   * `clearWhiteboard()` for a user's own clear, or `clear()` for a peer's.
   *
   * @internal
   */
  resetWhiteboard() {
    this.clear();
  }

  /**
   * Remove every item and reset the view, as the Clear tool does: emits a
   * `clear` event, and is an undo step of its own (part of the current one
   * inside `batch()`). Undo brings the items back, not the view. On an empty
   * board, only the view is reset.
   */
  public clearWhiteboard() {
    if (this.getItems().length > 0) {
      // Whatever was pending (text being typed) is its own step, not undone
      // along with the clear.
      this.batch(() => {
        this.store.reset();
        this.dispatchEvent(
          new CustomEvent("items-updated", { detail: { type: "clear" } })
        );
      });
    }
    this.coordsContext.reset();
    this.draw();
  }

  /** @internal */
  renderToolsList() {
    return this.toolbar.render();
  }

  /**
   * Set the zoom level, anchored on the center of the canvas.
   * Used for programmatic zoom changes such as the zoom dropdown.
   *
   * @param zoom The new zoom level (clamped between 25% and 400%). Ignored
   * when not a finite number.
   */
  setZoom(zoom: number) {
    if (this.canvas) {
      this.setZoomAtPoint(zoom, this.viewport.width / 2, this.viewport.height / 2);
    } else if (Number.isFinite(zoom)) {
      this.coordsContext.setZoom(clamp(zoom, 0.25, 4));
      this.draw();
    }
  }

  /**
   * Set the zoom level while keeping a given screen point anchored, so the
   * content zooms around that point (the cursor or the pinch center) rather
   * than around the canvas origin.
   *
   * @param zoom The new zoom level (clamped between 25% and 400%).
   * @param screenX The x-coordinate to anchor, in CSS pixels of the canvas.
   * @param screenY The y-coordinate to anchor, in CSS pixels of the canvas.
   * Ignored when any of them is not a finite number.
   */
  setZoomAtPoint(zoom: number, screenX: number, screenY: number) {
    // NaN or ±Infinity in any of them makes the sum one too.
    if (!Number.isFinite(zoom + screenX + screenY)) {
      return;
    }
    this.coordsContext.zoomToScreenPoint(
      clamp(zoom, 0.25, 4),
      screenX,
      screenY,
    );
    this.draw();
    // Keep the footer zoom indicator in sync with wheel/pinch zooming.
    this.requestUpdate();
  }

  /**
   * The part of the view that the panels floating over the board (menu,
   * toolbar, tool options, footer) leave uncovered, in CSS pixels of the
   * view. The whole view when they leave too little.
   */
  public getClearViewRect(): ViewRect {
    const size = this.getViewSize();
    const view = { left: 0, top: 0, right: size.width, bottom: size.height };
    const root = this.shadowRoot?.querySelector(".root");
    const canvas = this.canvas;
    if (!root || !canvas) {
      return view;
    }
    const panels = [
      ...root.querySelectorAll(
        ":scope > .menu, :scope > .tools, :scope > .tools-options, :scope > .footer-tools"
      ),
    ]
      .map((panel) => panel.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map((rect) => {
        // In the view's CSS pixels, even under a CSS transform.
        const from = clientToElement(canvas, rect.left, rect.top);
        const to = clientToElement(canvas, rect.right, rect.bottom);
        return { left: from.x, top: from.y, right: to.x, bottom: to.y };
      });
    return clearArea(view, panels);
  }

  /**
   * Pan the view, as little as needed, so some items show clear of the
   * panels floating over the board (centred when they do not fit). It is
   * done once the board has rendered, so a panel that a new selection opens
   * is taken into account.
   *
   * @param itemIds The items to show.
   * @returns A promise settled once the view is panned.
   */
  public async scrollItemsIntoView(itemIds: string[]): Promise<void> {
    await this.updateComplete;
    const items = itemIds
      .map((id) => this.getItemById(id))
      .filter((item): item is WhiteboardItem<WhiteboardItemType> => !!item);
    const box = groupBox(items);
    if (!box) {
      return;
    }
    const coords = this.coordsContext;
    const from = coords.convertToCanvas(box.x, box.y);
    const to = coords.convertToCanvas(box.x + box.width, box.y + box.height);
    const { dx, dy } = panToReveal(
      { left: from.x, top: from.y, right: to.x, bottom: to.y },
      this.getClearViewRect()
    );
    if (dx === 0 && dy === 0) {
      return;
    }
    const { x, y } = coords.getCoords();
    coords.setCoords(x + dx, y + dy);
    this.draw();
  }

  /**
   * Zoom and pan so every item shows, clear of the panels, without zooming
   * in past 100%. With no item, go back to the starting view. A board with
   * no size yet (not in the page, or hidden) is left as it is.
   */
  public fitToContent(): void {
    const coords = this.coordsContext;
    const box = groupBox(this.getItems());
    const area = this.getClearViewRect();
    const width = area.right - area.left;
    const height = area.bottom - area.top;
    if (!box) {
      coords.reset();
    } else if (width > 0 && height > 0) {
      coords.setZoom(
        clamp(
          Math.min(
            1,
            width / Math.max(box.width, 1),
            height / Math.max(box.height, 1)
          ),
          0.25,
          4
        )
      );
      const middle = coords.convertToCanvas(
        box.x + box.width / 2,
        box.y + box.height / 2
      );
      const { x, y } = coords.getCoords();
      coords.setCoords(
        x + (area.left + area.right) / 2 - middle.x,
        y + (area.top + area.bottom) / 2 - middle.y
      );
    }
    this.draw();
    this.requestUpdate();
  }

  /**
   * The box of the selection, as the size fields of the options panel show
   * it: a single item's own box (before it is turned), or the box around
   * several items. `x` and `y` are its top-left corner, in world units.
   * `null` when the selection cannot be resized.
   */
  public getSelectionSize(): BoundingRect | null {
    return this.keyboard.selectionSize();
  }

  /**
   * Resize the selection, from its top-left corner, as one undo step. An
   * item that keeps its proportions (a circle, a text) follows the side
   * given, and so does a group holding one; several items resize together,
   * like their box. A side that cannot grow (the height of a horizontal
   * line) is left as it is.
   *
   * @param width The new width, in world units, or `null` to keep it. At
   * most `MAX_COORDINATE` (1,000,000): a larger one is capped.
   * @param height The new height, in world units, or `null` to keep it. At
   * most `MAX_COORDINATE` too.
   * @returns Whether something was resized.
   */
  public resizeSelectionTo(
    width: number | null,
    height: number | null
  ): boolean {
    const size = this.getSelectionSize();
    if (!size) {
      return false;
    }
    // Peers refuse an item past the world's limits: never make one.
    width = width === null ? null : Math.min(width, MAX_COORDINATE);
    height = height === null ? null : Math.min(height, MAX_COORDINATE);
    let resized = false;
    this.batch(() => {
      if (width !== null && Number.isFinite(width) && width !== size.width) {
        resized = this.keyboard.resizeSelection("e", width - size.width, 0);
      }
      const now = this.getSelectionSize() ?? size;
      if (
        height !== null &&
        Number.isFinite(height) &&
        height !== now.height
      ) {
        resized =
          this.keyboard.resizeSelection("s", 0, height - now.height) ||
          resized;
      }
    });
    return resized;
  }

  /**
   * How far the selected item is turned, as the angle field of the options
   * panel shows it: from 0 to 360 degrees, clockwise on screen. For a line
   * or an arrow, the direction from its start to its end. `null` unless a
   * single item that can turn is selected.
   */
  public getSelectionAngle(): number | null {
    const items = this.getSelectedItems();
    const [item] = items;
    if (items.length !== 1 || !item.canRotate()) {
      return null;
    }
    let angle = item.getRotation();
    const path = item.getSelectionPath();
    if (path && path.length >= 2) {
      const from = path[0];
      const to = path[path.length - 1];
      angle += (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    }
    return normalizeDegrees(angle);
  }

  /**
   * Turn the selected item around its centre to an angle, as one undo step:
   * turning without dragging the handle. See `getSelectionAngle()`.
   *
   * @param degrees The angle to turn it to, clockwise on screen.
   * @returns Whether it turned.
   */
  public rotateSelectionTo(degrees: number): boolean {
    const current = this.getSelectionAngle();
    if (current === null || !Number.isFinite(degrees)) {
      return false;
    }
    // The shorter way round.
    let delta = normalizeDegrees(degrees - current);
    if (delta > 180) {
      delta -= 360;
    }
    if (Math.abs(delta) < 1e-6) {
      return false;
    }
    const item = this.getSelectedItems()[0];
    // Around the middle of a line itself (its box also holds an arrowhead),
    // or of the item's own box: typing angles one after the other leaves it
    // where it is.
    const path = item.getSelectionPath();
    const box = path?.length ? pointsBounds(path) : item.getBoundingBox();
    if (!box) {
      return false;
    }
    const update = item.rotateOperation(delta, {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    if (!update) {
      return false;
    }
    this.batch(() => this.partialItemUpdateById(item.getId(), update, true));
    void this.scrollItemsIntoView([item.getId()]);
    return true;
  }

  /**
   * Remove an item that turned out unwanted, such as a text left empty when
   * its editing ends: for collaborators too. Undo never brings it back blank
   * (see `WhiteboardTool.isBlankData()`): the steps that only left it blank
   * go, and its removal is a step of its own only if it held something
   * before. A change in progress (a drag) is not cut short.
   *
   * @param itemId The item to remove.
   */
  public discardItem(itemId: string): void {
    if (!this.getItemById(itemId)) {
      return;
    }
    this.history.discard(itemId, () => {
      // Recorded by the history itself: no commit before or after.
      const wasInteracting = this.interacting;
      this.interacting = true;
      try {
        this.store.removeItemById(itemId, true);
      } finally {
        this.interacting = wasInteracting;
      }
    });
  }

  /**
   * Get the last known pointer position, in world coordinates. Used by the
   * debug footer readout.
   *
   * @internal
   */
  public getMouseCoords(): Point {
    return this.mouseCoords;
  }

  /** @internal */
  renderMenu() {
    return html`<simple-whiteboard-menu
      class="menu"
      .instance=${this}
    ></simple-whiteboard-menu>`;
  }

  render() {
    return html`
      <div class="root" lang=${this.i18nContext.getResolvedLocale()} style="cursor: ${this.cursor}" @dragover=${this.handleDrop} @drop=${this.handleDrop}>
        ${this.renderMenu()}

        <slot name="tools"></slot>
        <div id="tools-tooltip" aria-hidden="true"></div>

        ${this.renderToolsList()} ${renderToolsOptions(this)}
        ${renderFooterTools(this)}

        <canvas
          tabindex="0"
          dir="ltr"
          role="application"
          aria-roledescription=${this.i18nContext.t(
            "whiteboard-roledescription"
          )}
          aria-label=${this.i18nContext.t("whiteboard-label")}
          aria-describedby="whiteboard-hint"
          @pointerdown="${this.handlePointerDown}"
          @mousedown="${this.handleMouseDown}"
          @mouseup="${this.handleMouseUp}"
          @mousemove="${this.handleMouseMove}"
          @wheel="${this.handleWheel}"
          @touchstart="${this.handleTouchStart}"
          @touchmove="${this.handleTouchMove}"
          @touchend="${this.handleTouchEnd}"
          @touchcancel="${this.handleTouchCancel}"
          @contextmenu="${this.handleContextMenu}"
          @dblclick="${this.handleDoubleClick}"
        ></canvas>

        <p id="whiteboard-hint" class="visually-hidden">
          ${this.i18nContext.t("whiteboard-hint", {
            selectAll: `${isApple() ? "Cmd" : this.i18nContext.t("key-ctrl")}+A`,
          })}
        </p>
        <p class="visually-hidden" role="status" aria-live="polite">
          ${this.keyboard.status}
        </p>

        ${this.contextMenu.render()} ${this.confirmation.render()}
      </div>
    `;
  }

  public getDefaultToolName(): string {
    return "pointer";
  }

  public getItems(): WhiteboardItem<WhiteboardItemType>[] {
    return this.store.getItems();
  }

  public getCoordsContext(): CoordsContext {
    return this.coordsContext;
  }

  public getI18nContext(): I18nContext {
    return this.i18nContext;
  }

  /**
   * Every item as plain JSON, to save the board or to bring a peer up to
   * date. Not a text or sticky note opened and not typed into yet: peers
   * only hear of it once it holds something.
   */
  public exportItems(): ExportedWhiteboardItem<WhiteboardItemType>[] {
    return this.store.exportItems();
  }

  // Changes applied without an event (`sendEvent = false`, imports, `clear()`)
  // come from elsewhere: a remote peer or the host app. The history takes them
  // in without recording them, so undo never reverts or deletes them.

  /**
   * Add an exported item (e.g. received from a peer), or replace the item with
   * the same id. Malformed items are skipped.
   */
  public importItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    shouldThrow = false,
  ): WhiteboardItem<WhiteboardItemType> | null {
    const imported = this.store.importItem(item, shouldThrow);
    if (imported) {
      this.history.absorb([imported.getId()]);
    }
    return imported;
  }

  /**
   * Replace every item with the given exported ones.
   *
   * @param items The exported items.
   * @param options `shouldThrow` throws on an invalid item instead of skipping
   * it (a boolean is accepted for it too, as before). `resetHistory` (default
   * `true`) starts a fresh undo history, which suits loading a document; pass
   * `false` when syncing with peers, so local undo steps are kept.
   */
  public importItems(
    items: ExportedWhiteboardItem<WhiteboardItemType>[],
    options: boolean | { shouldThrow?: boolean; resetHistory?: boolean } = {},
  ): void {
    const { shouldThrow = false, resetHistory = true } =
      typeof options === "boolean" ? { shouldThrow: options } : options ?? {};
    if (!this.store.importItems(items, shouldThrow)) {
      return;
    }
    if (resetHistory) {
      this.history.reset();
    } else {
      this.history.absorb("all");
    }
  }

  public setItems(items: WhiteboardItem<WhiteboardItemType>[]) {
    if (this.store.setItems(items)) {
      this.history.absorb("all");
    }
  }

  public addItem(
    item: WhiteboardItem<WhiteboardItemType>,
    sendEvent: boolean = true,
  ) {
    if (this.store.addItem(item, sendEvent) && !sendEvent) {
      this.history.absorb([item.getId()]);
    }
  }

  /**
   * Get the stacking-order index of an item (0 = back), or `null` if not found.
   */
  public getItemIndexById(itemId: string): number | null {
    return this.store.getItemIndexById(itemId);
  }

  public getItemById(
    itemId: string,
  ): WhiteboardItem<WhiteboardItemType> | null {
    return this.store.getItemById(itemId);
  }

  /**
   * The topmost item at a point in world coordinates: the one a click there
   * would pick, judged by the item's own shape (near a line's stroke, not
   * anywhere in its box), with a few pixels of tolerance.
   *
   * @param x The x coordinate, in world units.
   * @param y The y coordinate, in world units.
   */
  public getItemAt(
    x: number,
    y: number,
  ): WhiteboardItem<WhiteboardItemType> | null {
    const tolerance = HIT_TOLERANCE / this.coordsContext.getZoom();
    return topmostItemAt(this.getItems(), x, y, tolerance);
  }

  /**
   * Replace an item without emitting an event (e.g. applying a peer's
   * `update`), given live or as the exported JSON that `update` events carry.
   */
  public updateItem(itemId: string, item: ItemInput) {
    this.store.updateItem(itemId, item);
    this.history.absorb([itemId]);
  }

  public partialItemUpdateById(
    itemId: string,
    updates: Partial<WhiteboardItemType>,
    sendEvent = true,
  ) {
    this.store.partialItemUpdateById(itemId, updates, sendEvent);
    if (!sendEvent) {
      this.history.absorb([itemId]);
    }
  }

  /**
   * For the board's own tools: change some fields of several items at once
   * (a group dragged together) in one pass, emitting a `partial-update` for
   * each, as `partialItemUpdateById()` would.
   *
   * @internal
   */
  public moveItems(changes: ItemUpdate[]): void {
    this.store.partialUpdateItems(changes);
  }

  /**
   * Remove every item without emitting an event or recording an undo step
   * (e.g. applying a peer's `clear`). Use `clearWhiteboard()` for a user's
   * own, undoable clear.
   */
  public clear() {
    this.store.reset();
    this.history.absorb("all");
    this.draw();
  }

  // --- Undo / redo history ---------------------------------------------------
  //
  // The actual logic lives in `HistoryController`; these are the public,
  // documented entry points that simply delegate to it.

  /**
   * Record what changed since the last step as a new undo step.
   * Does nothing if nothing changed, or while an undo or redo is applied.
   */
  public commitHistory(): void {
    this.history.commit();
  }

  /**
   * Whether there is a change that can be undone.
   */
  public canUndo(): boolean {
    return this.history.canUndo();
  }

  /**
   * Whether there is a change that can be redone.
   */
  public canRedo(): boolean {
    return this.history.canRedo();
  }

  /**
   * Undo the last change. Ignored in the middle of a gesture (a drag).
   */
  public undo(): void {
    if (!this.inGesture()) {
      this.history.undo();
    }
  }

  /**
   * Redo the last undone change. Ignored in the middle of a gesture.
   */
  public redo(): void {
    if (!this.inGesture()) {
      this.history.redo();
    }
  }

  /** Whether a pointer gesture (a drag, a stroke) is in progress. */
  private inGesture(): boolean {
    return this.interacting && this.batching === 0;
  }

  public getPreviousTool() {
    return this.previousTool;
  }

  public getCurrentTool() {
    return this.currentTool;
  }

  /**
   * Activate a tool by its name (e.g. `"pen"`), and fire `tool-updated`. The
   * active tool picked again changes nothing. An action tool (see
   * `WhiteboardTool.isAction()`, like Clear) runs, and the active tool stays.
   * Before the tool elements have registered (before `ready`), the tool is
   * activated once they have. Picking a tool leaves "export selected area"
   * mode, and ends a gesture made with another tool.
   *
   * @param tool The name of the tool.
   * @param updatePreviousTool Whether the tool active until now becomes the
   * one `getPreviousTool()` gives (by default).
   * @returns `false`, with a warning, when no tool has that name.
   */
  public setCurrentTool(tool: string, updatePreviousTool = true): boolean {
    if (!this.toolsRegistered) {
      this.pendingTool = tool;
      return true;
    }
    const toolInstance = this.registeredTools.get(tool);
    if (!toolInstance) {
      console.warn(`simple-whiteboard: no tool is named "${tool}".`);
      return false;
    }
    // Picking a tool leaves "export selected area" mode, and ends a gesture
    // made with another tool (a shortcut, the API): that tool finishes it,
    // rather than the new one getting the rest of it.
    this.exporter.cancelAreaExport();
    if (this.interactionTool && this.interactionTool !== tool) {
      this.handleDrawingEnd();
    }
    // A one-off action is not a mode: the active tool stays, and so does
    // what it was doing (the selection, a text being edited).
    if (toolInstance.isAction?.()) {
      toolInstance.onToolSelected();
      return true;
    }
    if (tool === this.currentTool) {
      return true;
    }
    this.registeredTools.get(this.currentTool)?.onToolUnselected();
    if (updatePreviousTool) {
      this.previousTool = this.currentTool;
    }
    this.currentTool = tool;
    toolInstance.onToolSelected();
    this.dispatchEvent(
      new CustomEvent("tool-updated", { detail: { type: "select", name: tool } })
    );
    return true;
  }

  /** @internal */
  public setHoveredItemId(itemId: string | null) {
    this.store.setHoveredItemId(itemId);
  }

  /**
   * Set (or clear) the resize handle the pointer is currently over, so that it
   * can be highlighted. Redraws only when the hovered handle actually changes.
   *
   * @param name The name of the hovered resize handle, `null` when none is.
   *
   * @internal
   */
  public setHoveredResizeHandle(name: string | null) {
    if (name === this.hoveredResizeHandle) {
      return;
    }
    this.hoveredResizeHandle = name;
    this.draw();
  }

  /**
   * Get the name of the resize handle the pointer is currently over, if any.
   *
   * @internal
   */
  public getHoveredResizeHandle(): string | null {
    return this.hoveredResizeHandle;
  }

  /** @internal */
  public getHoveredItemId(): string | null {
    return this.store.getHoveredItemId();
  }

  /** @internal */
  public getHoveredItem(): WhiteboardItem<WhiteboardItemType> | null {
    return this.store.getHoveredItem();
  }

  public setSelectedItemId(itemId: string | null) {
    this.store.setSelectedItemId(itemId);
  }

  /**
   * The id of the selected item, when exactly one item is selected (`null`
   * when nothing, or several items, are selected).
   */
  public getSelectedItemId(): string | null {
    return this.store.getSelectedItemId();
  }

  /**
   * Select several items at once (an empty list clears the selection).
   * Unknown and repeated ids are ignored.
   *
   * @param itemIds The ids of the items to select.
   */
  public setSelectedItemIds(itemIds: string[]): void {
    this.store.setSelectedItemIds(itemIds);
  }

  /**
   * The ids of every selected item, in the order they were selected.
   */
  public getSelectedItemIds(): string[] {
    return this.store.getSelectedItemIds();
  }

  /**
   * Every selected item, in stacking order (bottom first).
   */
  public getSelectedItems(): WhiteboardItem<WhiteboardItemType>[] {
    return this.store.getSelectedItems();
  }

  /**
   * Whether the item is part of the selection.
   *
   * @param itemId The ID of the item.
   */
  public isItemSelected(itemId: string): boolean {
    return this.store.isItemSelected(itemId);
  }

  /**
   * The registered tool with this name, or `undefined` when there is none.
   *
   * @param toolName The tool's name, e.g. `"picture"`.
   */
  public getToolInstance(toolName: "picture"): PictureTool | undefined;
  public getToolInstance(
    toolName: string,
  ): WhiteboardTool<WhiteboardItem<WhiteboardItemType>> | undefined;
  public getToolInstance(
    toolName: string,
  ): WhiteboardTool<WhiteboardItem<WhiteboardItemType>> | undefined {
    return this.registeredTools.get(toolName);
  }

  public getSelectedItem(): WhiteboardItem<WhiteboardItemType> | null {
    return this.store.getSelectedItem();
  }

  public updateItemById(itemId: string, item: ItemInput, sendEvent = false) {
    this.store.updateItemById(itemId, item, sendEvent);
    if (!sendEvent) {
      this.history.absorb([itemId]);
    }
  }

  /**
   * Remove an item by its ID.
   *
   * @param itemId The ID of the item to remove.
   * @param sendEvent Whether to send an event to notify the removal of the item.
   */
  public removeItemById(itemId: string, sendEvent = false): void {
    this.store.removeItemById(itemId, sendEvent);
    if (!sendEvent) {
      this.history.absorb([itemId]);
    }
  }

  /**
   * Remove several items at once. A local removal (`sendEvent = true`) is
   * recorded as a single undo step.
   *
   * @param itemIds The IDs of the items to remove.
   * @param sendEvent Whether to send an event for each removed item.
   */
  public removeItemsByIds(itemIds: string[], sendEvent = false): void {
    this.batch(() => {
      itemIds.forEach((id) => this.removeItemById(id, sendEvent));
    });
  }

  // --- Clipboard ---------------------------------------------------------------

  /**
   * Copy the selected items, to paste them later on this board or another
   * one: on the page, and also in another tab through the system clipboard,
   * which browsers only let the page write to during a user action (such as
   * a click or a key press) while the board has focus.
   *
   * @returns How many items were copied.
   */
  public copySelection(): number {
    return this.clipboard.copy();
  }

  /**
   * Copy the selected items, then remove them (as one undo step).
   *
   * @returns How many items were cut.
   */
  public cutSelection(): number {
    return this.clipboard.cut();
  }

  /**
   * Whether there is something to paste with `paste()`: items copied on this
   * page.
   */
  public canPaste(): boolean {
    return this.clipboard.canPaste();
  }

  /**
   * Whether `pasteFromClipboard()` may find something to paste: items copied
   * on this page, or a system clipboard the browser lets the board read.
   */
  public canPasteFromClipboard(): boolean {
    return this.clipboard.canPasteFromClipboard();
  }

  /**
   * Paste what the system clipboard holds, as the context menu does: items
   * copied from a board (in any tab), otherwise a picture, otherwise text,
   * each to the first tool that takes it. The browser may ask for permission
   * first; when it refuses, or cannot read the clipboard, this does what
   * `paste()` does. Centred on `at` (world coordinates) when given.
   *
   * @param at Where to put what is pasted.
   */
  public pasteFromClipboard(at?: Point): Promise<void> {
    return this.clipboard.pasteFromClipboard(at);
  }

  /**
   * Add a copy of what was copied or cut last on this page, and select it.
   * Centred on `at` (world coordinates) when given, otherwise placed a little
   * away from the copied items, further at each paste (or in the middle of
   * the view when that would be out of sight). Ignored in the middle of a
   * gesture (a drag).
   *
   * @param at Where to put the pasted items.
   * @returns The ids of the new items.
   */
  public paste(at?: Point): string[] {
    return this.inGesture() ? [] : this.clipboard.paste(at);
  }

  /**
   * Add a copy of the selected items next to them, and select it. Leaves the
   * clipboard alone. Ignored in the middle of a gesture.
   *
   * @returns The ids of the new items.
   */
  public duplicateSelection(): string[] {
    return this.inGesture() ? [] : this.clipboard.duplicate();
  }

  // --- Editing ---------------------------------------------------------------

  /**
   * Whether the content of an item can be edited (the words of a text or a
   * sticky note), with `editItem()`.
   *
   * @param itemId The ID of the item.
   */
  public canEditItem(itemId: string): boolean {
    const item = this.getItemById(itemId);
    const tool = item && this.getToolInstance(item.getType());
    return !!item && !!tool && tool.canEditItem(item);
  }

  /**
   * Select an item and start editing its content, when it can be edited.
   *
   * @param itemId The ID of the item.
   * @returns Whether editing started.
   */
  public editItem(itemId: string): boolean {
    const item = this.getItemById(itemId);
    const tool = item && this.getToolInstance(item.getType());
    if (!item || !tool || !tool.canEditItem(item)) {
      return false;
    }
    tool.editItem(item);
    return true;
  }

  /**
   * Say something to assistive technology, through the board's live region:
   * what an action did, when it is not visible otherwise. Custom tools can use
   * it for their own actions.
   *
   * @param message The text to announce, already translated.
   * @param whenKeysStop Wait until keys stop repeating (half a second without
   * a new message), saying only the last message: for what each press of a
   * held arrow key changes.
   */
  public announce(message: string, whenKeysStop = false): void {
    if (whenKeysStop) {
      this.keyboard.announceLater(message);
    } else {
      this.keyboard.announce(message);
    }
  }

  /**
   * Run several local changes as a single undo step.
   *
   * @param changes The changes to make.
   */
  public batch(changes: () => void): void {
    const wasInteracting = this.interacting;
    if (!wasInteracting) {
      this.commitHistory();
    }
    this.interacting = true;
    this.batching++;
    try {
      changes();
    } finally {
      this.interacting = wasInteracting;
      this.batching--;
    }
    if (!wasInteracting) {
      this.commitHistory();
    }
  }

  // --- Item stacking order (z-order) -----------------------------------------
  //
  // Items are drawn in array order: the first item is at the back, the last one
  // is on top. The logic lives in `ItemStore`; these delegate to it.

  /**
   * Move an item to a specific position in the stacking order.
   */
  public moveItemToIndex(
    itemId: string,
    toIndex: number,
    sendEvent = true,
  ): void {
    this.store.moveItemToIndex(itemId, toIndex, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Move an item one step towards the front (drawn on top).
   */
  public moveItemForward(itemId: string, sendEvent = true): void {
    this.store.moveItemForward(itemId, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Move an item one step towards the back (drawn behind).
   */
  public moveItemBackward(itemId: string, sendEvent = true): void {
    this.store.moveItemBackward(itemId, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Move an item all the way to the front.
   */
  public bringItemToFront(itemId: string, sendEvent = true): void {
    this.store.bringItemToFront(itemId, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Move an item all the way to the back.
   */
  public sendItemToBack(itemId: string, sendEvent = true): void {
    this.store.sendItemToBack(itemId, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Move several items together in the stacking order, keeping their order
   * among themselves, e.g. the selected items.
   *
   * @param itemIds The IDs of the items to move.
   * @param placement `front` or `back` for all the way, `forward` or
   * `backward` for one step.
   * @param sendEvent Whether to send an event to notify the new order.
   */
  public arrangeItems(
    itemIds: string[],
    placement: Placement,
    sendEvent = true,
  ): void {
    const order = this.getItems().map((item) => item.getId());
    const arranged = arrangeOrder(order, itemIds, placement);
    if (arranged.every((id, index) => id === order[index])) {
      return;
    }
    this.applyItemsOrder(arranged, sendEvent);
  }

  /**
   * Turn items together around the middle of the box around them (an item
   * alone turns around its own centre), as one undo step. Items that cannot
   * turn are left as they are.
   *
   * @param itemIds The IDs of the items to turn.
   * @param degrees How much to turn them, clockwise.
   * @param sendEvent Whether to send an event for each change.
   */
  public rotateItems(
    itemIds: string[],
    degrees: number,
    sendEvent = true,
  ): void {
    const items = itemIds
      .map((id) => this.getItemById(id))
      .filter((item) => item !== null);
    const box = groupBox(items);
    if (!box || degrees === 0) {
      return;
    }
    const pivot = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Peers refuse an item past the world's limits: never make one.
    if (!turnItemsWithinWorld(items, pivot)) {
      return;
    }
    this.batch(() => {
      items.forEach((item) => {
        const update = item.rotateOperation(degrees, pivot);
        if (update) {
          this.partialItemUpdateById(item.getId(), update, sendEvent);
        }
      });
    });
  }

  /**
   * Reorder every item to match the given list of IDs. Items whose ID is not in
   * the list keep their relative order and are appended at the end. This is
   * used to apply a stacking-order change coming from another client.
   */
  public applyItemsOrder(orderIds: string[], sendEvent = false): void {
    this.store.applyItemsOrder(orderIds, sendEvent);
    if (!sendEvent) {
      this.history.absorb([]);
    }
  }

  /**
   * Download what the view shows as a PNG image, at the screen's resolution:
   * the items in their own colours (light, whatever the theme), without the
   * selection or any other overlay. Pictures still loading are waited for.
   *
   * @param options Options for the download.
   * @returns A promise settled once the download has started.
   */
  public downloadCurrentCanvasAsPng(
    options?: CanvasPngExportOptions,
  ): Promise<void> {
    return this.exporter.downloadCurrentView(options);
  }

  // --- Full-view and selected-area export ------------------------------------
  //
  // The region rendering and the area-selection gesture live in
  // `ExportController`; these are the public entry points that delegate to it.

  /**
   * Download every item on the board as a single PNG, framed to their combined
   * bounding box — regardless of the current pan and zoom. Falls back to the
   * current view when the board is empty.
   *
   * @param options Options for the download.
   */
  public downloadFullViewAsPng(
    options?: CanvasPngExportOptions,
  ): Promise<void> {
    return this.exporter.downloadFullView(options);
  }

  /**
   * Download an arbitrary world-space region as a PNG.
   *
   * @param worldRect The region to export, in world coordinates.
   * @param options Options for the download.
   */
  public downloadRegionAsPng(
    worldRect: BoundingRect,
    options?: CanvasPngExportOptions,
  ): Promise<void> {
    return this.exporter.downloadRegion(worldRect, options);
  }

  /**
   * Enter "export a selected area" mode: a drag on the canvas, or two clicks
   * on opposite corners, picks a rectangle, exported as a PNG. Enter on the
   * board exports the selection (or the whole view without one), and Escape
   * cancels.
   *
   * @param options Options for the resulting download.
   */
  public startAreaExport(options?: CanvasPngExportOptions): void {
    this.exporter.startAreaExport(options);
    // The selection happens on the canvas, so focus goes there: Escape (which
    // only reaches the board while focus is inside it) can then cancel, even
    // when the menu item that started this did not keep focus (Safari).
    this.canvas?.focus({ preventScroll: true });
    this.announce(this.i18nContext.t("whiteboard-area-export"));
  }

  /**
   * Cancel an in-progress "export selected area" gesture without exporting.
   */
  public cancelAreaExport(): void {
    this.exporter.cancelAreaExport();
  }

  /**
   * Get the canvas element.
   * @returns The canvas element.
   */
  public getCanvasElement(): HTMLCanvasElement | undefined {
    return this.canvas;
  }

  /**
   * Set the cursor style for the whiteboard.
   */
  public setCursor(cursor: string): void {
    this.cursor = cursor;
    this.requestUpdate("cursor", this.cursor);
  }

  /**
   * Get the current cursor style.
   */
  public getCursor(): string {
    return this.cursor;
  }

  // --- Controller bridge -----------------------------------------------------
  // Small accessors the ItemStore needs to coordinate with the interaction and
  // history state that the element owns.

  /**
   * Whether a pointer interaction (drawing/dragging) is currently in progress.
   */
  public isInteracting(): boolean {
    return this.interacting;
  }

  /**
   * Whether the board is currently shown on the dark theme (set to `dark`, or
   * to `auto` on a system that prefers dark).
   */
  public isDarkTheme(): boolean {
    return this.themeState.isDark;
  }

  /**
   * Whether an undo or redo is currently being applied.
   */
  public isRestoringHistory(): boolean {
    return this.history.isApplying;
  }

  /**
   * Start a fresh undo history from the board as it is: every undo and redo
   * step is forgotten.
   */
  public resetHistoryBaseline(): void {
    this.history.reset();
  }
}
