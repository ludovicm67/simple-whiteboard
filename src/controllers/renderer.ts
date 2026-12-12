import rough from "roughjs";
import { CoordsContext } from "../lib/coords";
import {
  WhiteboardItem,
  WhiteboardItemType,
  drawItemSafely,
} from "../lib/item";
import { DrawingContext, RoughCanvas } from "../lib/types";
import { drawDottedBackground } from "../lib/background";
import {
  drawGroupSelection,
  drawSelection,
  type SelectionColors,
} from "../render/selection";
import { isGroupResizable, showsRotateHandle } from "../lib/group";
import { toDarkColor } from "../lib/theme";

/** Fill of an idle resize handle, when `--sw-surface` cannot be resolved. */
const DEFAULT_HANDLE_FILL = "#fff";

/** Accent color used when the `--sw-accent` token cannot be resolved. */
const DEFAULT_ACCENT = "#135aa0";

/**
 * The slice of the whiteboard that the renderer needs.
 */
export interface RendererHost {
  getCanvasElement(): HTMLCanvasElement | undefined;
  /** Size of the drawing surface in CSS pixels (the space everything is drawn in). */
  getViewSize(): { width: number; height: number };
  /** Device pixels per CSS pixel in the canvas backing store. */
  getPixelRatio(): number;
  getCoordsContext(): CoordsContext;
  getItems(): WhiteboardItem<WhiteboardItemType>[];
  readonly dottedBackground: boolean;
  /** The selected items, in stacking order. */
  getSelectedItems(): WhiteboardItem<WhiteboardItemType>[];
  getHoveredItem(): WhiteboardItem<WhiteboardItemType> | null;
  /** Name of the resize handle the pointer is currently over, if any. */
  getHoveredResizeHandle(): string | null;
  /** Whether the board is shown on the dark theme (drawings are recoloured). */
  isDarkTheme(): boolean;
  /**
   * Draw transient overlays (the active tool's overlay, the export marquee, …)
   * on top of the items and the selection boxes. Called at the end of a render.
   */
  drawOverlays(
    drawingContext: DrawingContext,
    context: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void;
}

/**
 * Renders the whiteboard onto its canvas and coalesces redraws.
 *
 * Multiple {@link draw} calls within the same animation frame collapse into a
 * single render (CPU optimization), and items whose bounding box lies entirely
 * outside the viewport are skipped (viewport culling).
 */
export class CanvasRenderer {
  // Used to coalesce redraws into a single render per frame.
  private scheduled = false;
  private rafId = 0;
  /** The Rough.js canvas, kept as long as the canvas element is the same. */
  private roughCanvas?: { canvas: HTMLCanvasElement; rough: RoughCanvas };

  constructor(private readonly host: RendererHost) {}

  /**
   * Request a redraw. Redraws are coalesced with `requestAnimationFrame`, so
   * many calls within the same frame result in a single render.
   */
  draw(): void {
    if (this.scheduled) {
      return;
    }
    this.scheduled = true;
    this.rafId = requestAnimationFrame(() => {
      this.scheduled = false;
      this.render();
    });
  }

  /**
   * Force a synchronous redraw, cancelling any pending scheduled one. Used when
   * the canvas pixels must be up-to-date immediately (e.g. before exporting).
   */
  flush(options: { light?: boolean } = {}): void {
    if (this.scheduled) {
      cancelAnimationFrame(this.rafId);
      this.scheduled = false;
    }
    this.render(options.light ? false : this.host.isDarkTheme());
  }

  /**
   * Cancel any pending scheduled redraw (e.g. when the host is detached).
   */
  cancel(): void {
    if (this.scheduled) {
      cancelAnimationFrame(this.rafId);
      this.scheduled = false;
    }
  }

  /**
   * Build a drawing context (2D context + Rough canvas + coordinates) for the
   * on-screen canvas.
   */
  generateDrawingContext(
    dark: boolean = this.host.isDarkTheme()
  ): DrawingContext {
    const canvas = this.host.getCanvasElement();
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      throw new Error("Canvas not found");
    }
    if (this.roughCanvas?.canvas !== canvas) {
      this.roughCanvas = {
        canvas,
        rough: rough.canvas(canvas, { options: { seed: 42 } }),
      };
    }
    return {
      canvas: context,
      roughCanvas: this.roughCanvas.rough,
      coords: this.host.getCoordsContext(),
      requestRedraw: () => this.draw(),
      color: dark ? toDarkColor : undefined,
    };
  }

  /**
   * The accent color the whiteboard is themed with, so that what is drawn on
   * the canvas follows the same `--sw-accent` token as the surrounding UI.
   */
  private getAccentColor(canvas: HTMLCanvasElement): string {
    return this.getToken(canvas, "--sw-accent") || DEFAULT_ACCENT;
  }

  /** The value of one of the whiteboard's CSS tokens, or "" when unset. */
  private getToken(canvas: HTMLCanvasElement, name: string): string {
    return getComputedStyle(canvas).getPropertyValue(name).trim();
  }

  /** The fill of an idle resize handle: the panels' surface colour. */
  private handleFill(canvas: HTMLCanvasElement): string {
    return this.getToken(canvas, "--sw-surface") || DEFAULT_HANDLE_FILL;
  }

  /** The colours the selection is drawn with, from the whiteboard's tokens. */
  private selectionColors(canvas: HTMLCanvasElement): SelectionColors {
    return {
      accent: this.getAccentColor(canvas),
      surface: this.handleFill(canvas),
    };
  }

  /**
   * Draw the selection outline (and, when resizable, the resize handles) of
   * an item.
   *
   * @param context The 2D context to draw on.
   * @param item The item to outline.
   * @param boxColor Color of the outline; defaults to the whiteboard accent color.
   * @param isResizable Whether to draw the item's resize handles.
   */
  drawItemBox(
    context: CanvasRenderingContext2D,
    item: WhiteboardItem<WhiteboardItemType>,
    boxColor?: string,
    isResizable = false
  ): void {
    const colors = this.selectionColors(context.canvas);
    drawSelection(
      context,
      item,
      this.host.getCoordsContext(),
      { ...colors, accent: boxColor ?? colors.accent },
      { handles: isResizable }
    );
  }

  /**
   * Actually render the canvas: dotted background (if enabled), items (with
   * viewport culling), then the hover/selection boxes and finally the overlays.
   */
  private render(dark = this.host.isDarkTheme()): void {
    const canvas = this.host.getCanvasElement();
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      return;
    }

    // Draw in CSS pixels: the base transform maps them onto the (HiDPI)
    // backing store, so nothing else needs to know about the pixel ratio.
    const { width, height } = this.host.getViewSize();
    const ratio = this.host.getPixelRatio();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const coords = this.host.getCoordsContext();

    // Optional dotted background, drawn behind every item.
    if (this.host.dottedBackground) {
      // The dots follow the `--sw-dots` token, except in a light render of a
      // dark board (an export), which keeps the default light dots.
      const themed = dark === this.host.isDarkTheme();
      drawDottedBackground(context, coords.toCamera(), width, height, {
        color: (themed && this.getToken(canvas, "--sw-dots")) || undefined,
      });
    }

    // Draw the items, skipping the ones that are not visible. Selected items
    // are always drawn: one may manage an on-screen editor (e.g. the text tool).
    const drawingContext = this.generateDrawingContext(dark);
    const visibleRect = coords.getVisibleWorldRect(width, height);
    const selectedItems = this.host.getSelectedItems();
    const selected = new Set(selectedItems);
    this.host.getItems().forEach((item) => {
      drawItemSafely(
        item,
        drawingContext,
        selected.has(item) ? null : visibleRect
      );
    });

    // Draw the hover and selection boxes on top of the items. The hovered item
    // gets a quieter version of the same box, and is skipped when it is also
    // selected so the two never stack. Several selected items get a box around
    // the whole group.
    const colors = this.selectionColors(canvas);
    const hoveredItem = this.host.getHoveredItem();
    if (hoveredItem && !selected.has(hoveredItem)) {
      drawSelection(context, hoveredItem, coords, colors, { hover: true });
    }
    const hoveredHandle = this.host.getHoveredResizeHandle();
    if (selectedItems.length === 1) {
      const [selectedItem] = selectedItems;
      drawSelection(context, selectedItem, coords, colors, {
        handles: selectedItem.isResizable(),
        hoveredHandle,
        rotateHandle: showsRotateHandle(selectedItems),
      });
    } else if (selectedItems.length > 1) {
      drawGroupSelection(context, selectedItems, coords, colors, {
        handles: isGroupResizable(selectedItems),
        hoveredHandle,
        rotateHandle: showsRotateHandle(selectedItems),
      });
    }

    // Transient overlays (tool cursor, export marquee) on top of everything.
    this.host.drawOverlays(drawingContext, context, width, height);
  }
}
