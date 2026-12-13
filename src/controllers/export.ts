import rough from "roughjs";
import { CoordsContext } from "../lib/coords";
import {
  WhiteboardItem,
  WhiteboardItemType,
  drawItemSafely,
} from "../lib/item";
import { BoundingRect, DrawingContext, Point } from "../lib/types";
import { drawDottedBackground } from "../lib/background";
import { isFiniteBox } from "../lib/selectionBox";
import {
  downloadCanvasAsPng,
  CanvasPngExportOptions,
} from "../lib/canvasExport";

/**
 * The slice of the whiteboard that the export controller needs.
 */
export interface ExportHost {
  getItems(): WhiteboardItem<WhiteboardItemType>[];
  getCoordsContext(): CoordsContext;
  /** Whether the dotted background is enabled (drawn behind exported content). */
  readonly dottedBackground: boolean;
  /** Size of the view in CSS pixels. */
  getViewSize(): { width: number; height: number };
  /** Device pixels per CSS pixel on the screen. */
  getPixelRatio(): number;
  getCanvasElement(): HTMLCanvasElement | undefined;
  isDarkTheme(): boolean;
  draw(): void;
  requestUpdate(): void;
  setCursor(cursor: string): void;
  getCursor(): string;
}

/** The marquee's colours when the theme's tokens cannot be read. */
const DEFAULT_ACCENT = "#135aa0";
const DEFAULT_BACKDROP = "rgba(15, 23, 42, 0.28)";

/** Largest side (in pixels) an exported image may reach. */
const MAX_EXPORT_DIMENSION = 4096;

/**
 * Owns PNG export: the current view, the whole board ("full view") and an
 * interactively selected region ("selected area"), including the marquee
 * gesture and its overlay.
 *
 * Every export re-renders the items (and the dotted background) onto a
 * detached canvas through a dedicated coordinate system, in their own (light)
 * colours, once every picture has loaded. It never includes the
 * selection/hover boxes or tool overlays.
 */
export class ExportController {
  // Area-selection gesture state (world coordinates).
  private selecting = false;
  private start: Point | null = null;
  private current: Point | null = null;
  // After a click (rather than a drag), the first corner stays put, and the
  // next click picks the opposite one: no dragging needed.
  private anchored = false;
  private options: CanvasPngExportOptions = {};
  // The tool's cursor, given back when the mode ends.
  private cursorBefore = "default";

  constructor(private readonly host: ExportHost) {}

  /**
   * Whether an "export selected area" gesture is currently in progress.
   */
  get isSelectingArea(): boolean {
    return this.selecting;
  }

  // --- Current view ----------------------------------------------------------

  /**
   * Export what the view shows, at the screen's resolution, without the
   * selection, hover or tool overlays.
   */
  downloadCurrentView(options?: CanvasPngExportOptions): Promise<void> {
    const { width, height } = this.host.getViewSize();
    const coords = this.host.getCoordsContext();
    return this.download(
      coords.getVisibleWorldRect(width, height),
      { scale: coords.getZoom(), ratio: this.host.getPixelRatio() },
      options
    );
  }

  // --- Full view -------------------------------------------------------------

  /**
   * Export every item on the board, framed to their combined bounding box —
   * regardless of the current pan/zoom. Falls back to the current view when the
   * board is empty.
   */
  downloadFullView(options?: CanvasPngExportOptions): Promise<void> {
    const bbox = this.getItemsBoundingBox();
    if (!bbox) {
      return this.downloadCurrentView(options);
    }
    return this.download(
      bbox,
      { scale: this.scaleFor(bbox, 24), padding: 24 },
      options
    );
  }

  // --- Arbitrary region ------------------------------------------------------

  /**
   * Export an arbitrary world-space region as a PNG. A region without a
   * finite, positive size exports nothing.
   */
  async downloadRegion(
    worldRect: BoundingRect,
    options?: CanvasPngExportOptions
  ): Promise<void> {
    if (
      !(worldRect?.width > 0 && worldRect.height > 0) ||
      !isFiniteBox(worldRect)
    ) {
      return;
    }
    return this.download(
      worldRect,
      { scale: this.scaleFor(worldRect, 0) },
      options
    );
  }

  /**
   * Once every item can be drawn completely (pictures loaded or failed),
   * render a region and download it.
   */
  private async download(
    worldRect: BoundingRect,
    render: { scale: number; padding?: number; ratio?: number },
    options?: CanvasPngExportOptions
  ): Promise<void> {
    await Promise.all(this.host.getItems().map((item) => item.whenReady()));
    const canvas = this.renderRegionToCanvas(worldRect, render);
    await downloadCanvasAsPng(canvas, options);
    // Re-render on-screen: the off-screen pass may have touched transient item
    // state (e.g. a text item's editing flag).
    this.host.draw();
  }

  // --- Selected area (interactive) -------------------------------------------

  /**
   * Enter "export a selected area" mode: the next pointer drag draws a
   * rectangle, and releasing exports that region as a PNG.
   */
  startAreaExport(options?: CanvasPngExportOptions): void {
    this.options = options ?? {};
    if (!this.selecting) {
      this.cursorBefore = this.host.getCursor();
    }
    this.selecting = true;
    this.start = null;
    this.current = null;
    this.anchored = false;
    this.host.setCursor("crosshair");
    this.host.draw();
    this.host.requestUpdate();
  }

  /**
   * Cancel an in-progress "export selected area" gesture without exporting.
   */
  cancelAreaExport(): void {
    if (this.selecting) {
      this.exitAreaExport();
    }
  }

  /**
   * Export a region chosen without dragging (Enter, from the keyboard), and
   * leave the mode.
   *
   * @param worldRect The region, in world coordinates.
   */
  exportArea(worldRect: BoundingRect): void {
    const options = this.options;
    this.exitAreaExport();
    void this.downloadRegion(worldRect, options);
  }

  /**
   * Begin the marquee at a canvas-space point, or, after a first click, pick
   * its opposite corner.
   */
  pointerDown(x: number, y: number): void {
    // Kept in world coordinates: the view may pan or zoom between two
    // clicks, to reach the far corner.
    const at = this.host.getCoordsContext().convertFromCanvas(x, y);
    if (this.anchored && this.start) {
      this.current = at;
      this.host.draw();
      return;
    }
    this.start = at;
    this.current = at;
    this.host.draw();
  }

  /**
   * Update the marquee's far corner while dragging, or while the pointer
   * moves after a first click.
   */
  pointerMove(x: number, y: number): void {
    if (!this.start) {
      return;
    }
    this.current = this.host.getCoordsContext().convertFromCanvas(x, y);
    this.host.draw();
  }

  /**
   * Finish the gesture: export the picked region and leave the mode. A
   * region too small to be meant (a click) is its first corner instead.
   */
  pointerUp(): void {
    const start = this.start;
    const current = this.current;
    const options = this.options;
    if (!start || !current) {
      this.exitAreaExport();
      return;
    }

    const x1 = Math.min(start.x, current.x);
    const y1 = Math.min(start.y, current.y);
    const x2 = Math.max(start.x, current.x);
    const y2 = Math.max(start.y, current.y);

    // Too small on screen to be meant: a click.
    const zoom = this.host.getCoordsContext().getZoom();
    if ((x2 - x1) * zoom < 4 || (y2 - y1) * zoom < 4) {
      this.anchored = true;
      this.host.draw();
      return;
    }
    this.exitAreaExport();
    void this.downloadRegion(
      { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
      options
    );
  }

  /**
   * Draw the "export a selected area" marquee: everything outside the picked
   * rectangle is dimmed, and the rectangle itself gets a dashed accent border.
   */
  drawMarquee(
    context: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void {
    if (!this.selecting) {
      return;
    }

    context.save();
    // The theme's colours, so the mode shows on the dark board too.
    const style = getComputedStyle(context.canvas);
    const accent =
      style.getPropertyValue("--sw-accent").trim() || DEFAULT_ACCENT;
    const backdrop =
      style.getPropertyValue("--sw-backdrop").trim() || DEFAULT_BACKDROP;
    context.strokeStyle = accent;
    context.lineWidth = 1.5;
    context.setLineDash([6, 4]);

    // Before the first drag, dim the whole canvas and frame it, as a hint
    // that a region is expected.
    if (!this.start || !this.current) {
      context.globalAlpha = 0.65;
      context.fillStyle = backdrop;
      context.fillRect(0, 0, width, height);
      context.globalAlpha = 1;
      context.strokeRect(4.5, 4.5, width - 9, height - 9);
      context.restore();
      return;
    }

    const coords = this.host.getCoordsContext();
    const start = coords.convertToCanvas(this.start.x, this.start.y);
    const current = coords.convertToCanvas(this.current.x, this.current.y);
    const rx = Math.min(start.x, current.x);
    const ry = Math.min(start.y, current.y);
    const rw = Math.abs(current.x - start.x);
    const rh = Math.abs(current.y - start.y);

    // Dim everything around the selection (four bands), leaving it clear.
    context.fillStyle = backdrop;
    context.fillRect(0, 0, width, ry);
    context.fillRect(0, ry + rh, width, height - (ry + rh));
    context.fillRect(0, ry, rx, rh);
    context.fillRect(rx + rw, ry, width - (rx + rw), rh);

    // Dashed accent border around the selection.
    context.strokeRect(rx + 0.5, ry + 0.5, rw, rh);

    context.restore();
  }

  // --- Internals -------------------------------------------------------------

  /**
   * Leave "export selected area" mode and reset its state.
   */
  private exitAreaExport(): void {
    this.selecting = false;
    this.start = null;
    this.current = null;
    this.anchored = false;
    this.host.setCursor(this.cursorBefore);
    this.host.draw();
    this.host.requestUpdate();
  }

  /**
   * Compute the world-space bounding box that encloses every item, or `null`
   * when the board is empty.
   */
  private getItemsBoundingBox(): BoundingRect | null {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const item of this.host.getItems()) {
      const box = item.getBounds();
      if (!isFiniteBox(box)) {
        continue;
      }
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.width);
      maxY = Math.max(maxY, box.y + box.height);
    }

    if (!Number.isFinite(minX)) {
      return null;
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /**
   * Pick an output scale (pixels per world unit): 2x for crispness, but reduced
   * so the largest side, with the padding, never exceeds a sane limit.
   * Zoom-independent, so the same content always exports at the same
   * resolution.
   */
  private scaleFor(rect: BoundingRect, padding: number): number {
    const longestSide = Math.max(rect.width, rect.height) + padding * 2 || 1;
    return Math.min(2, MAX_EXPORT_DIMENSION / longestSide);
  }

  /**
   * Render a world-space region onto a fresh, detached canvas and return it.
   * The region is drawn `scale` CSS pixels per world unit, and `ratio` device
   * pixels per CSS pixel.
   */
  private renderRegionToCanvas(
    worldRect: BoundingRect,
    {
      scale,
      padding = 0,
      ratio = 1,
    }: { scale: number; padding?: number; ratio?: number }
  ): HTMLCanvasElement {
    // Expand the region by the padding (in world units).
    const region: BoundingRect = {
      x: worldRect.x - padding,
      y: worldRect.y - padding,
      width: worldRect.width + padding * 2,
      height: worldRect.height + padding * 2,
    };

    const width = region.width * scale;
    const height = region.height * scale;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return canvas;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    // A temporary coordinate system that maps the region onto the output
    // canvas: the region's top-left world point maps to (0, 0), and one world
    // unit is `scale` output pixels.
    const coords = new CoordsContext();
    coords.setOffset(0, 0);
    coords.setZoom(scale);
    coords.setCoords(-region.x * scale, -region.y * scale);

    // Dotted background (if enabled), then every item that intersects the
    // region, in stacking order. The dots follow the `--sw-dots` token, but
    // not its dark value: an export is light.
    if (this.host.dottedBackground) {
      const board = this.host.getCanvasElement();
      const color =
        board && !this.host.isDarkTheme()
          ? getComputedStyle(board).getPropertyValue("--sw-dots").trim()
          : "";
      drawDottedBackground(ctx, coords.toCamera(), width, height, {
        color: color || undefined,
      });
    }

    const roughCanvas = rough.canvas(canvas, { options: { seed: 42 } });
    const drawingContext: DrawingContext = { canvas: ctx, roughCanvas, coords };
    this.host.getItems().forEach((item) => {
      drawItemSafely(item, drawingContext, region);
    });

    return canvas;
  }
}
