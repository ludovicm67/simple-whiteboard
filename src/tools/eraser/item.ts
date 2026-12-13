import getStroke from "perfect-freehand";
import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../../lib/item";
import { DrawingContext } from "../../lib/types";
import { drawInWorld, themeColor } from "../../lib/canvas";
import { fillableStroke } from "../../lib/freehand";
import { getSvgPathFromStroke } from "../../lib/svg";
import { pointsBounds, type Rect } from "../../lib/geometry";
import {
  number,
  object,
  optional,
  string,
  type Validator,
  pick,
  pointsOf,
  strokePath,
} from "../../lib/validate";

export const ERASER_ITEM_TYPE = "eraser";

/**
 * The shape of a eraser item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const ERASER_DATA: Validator = fillableStroke(
  object({
    path: strokePath,
    options: object({
      color: optional(string()),
      size: optional(number(0, 500)),
      smoothing: optional(number(-1, 1)),
      thinning: optional(number(-1, 1)),
      streamline: optional(number(-1, 1)),
    }),
  })
);

export const itemBuilder = (item: EraserItemType, id?: string) =>
  new EraserItem(item, id);

/** The options the item keeps (see `pick`). */
const ERASER_OPTION_KEYS: (keyof EraserItemOptions)[] = [
  "color",
  "size",
  "smoothing",
  "thinning",
  "streamline",
];

/**
 * The options the item keeps: only the known ones (see `pick`), with the
 * tool's defaults for the optional ones its data may lack.
 */
const eraserOptions = (options: EraserItemOptions): EraserItemOptions => ({
  ...{ color: "#ffffff" },
  ...pick(options, ERASER_OPTION_KEYS),
});

export interface EraserItemOptions {
  color: string;
  size: number;
  smoothing?: number;
  thinning?: number;
  streamline?: number;
}

/**
 * Type for a eraser item.
 */
export interface EraserItemType extends WhiteboardItemType {
  path: { x: number; y: number }[];
  options: EraserItemOptions;
}

/**
 * Class for a eraser item.
 */
export class EraserItem extends WhiteboardItem<EraserItemType> {
  private path: { x: number; y: number }[];
  private pathBounds: {
    path: { x: number; y: number }[];
    box: Rect;
  } | null = null;
  private options: EraserItemOptions;

  /**
   * The stroke outline in world coordinates, drawn on every frame under the
   * current pan and zoom. Built on first draw, dropped whenever the item
   * changes.
   */
  private outline: Path2D | null = null;

  constructor(item: EraserItemType, id?: string) {
    super(item, id);

    this.path = pointsOf(item.path);
    this.options = eraserOptions(item.options);
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return ERASER_ITEM_TYPE;
  }

  /**
   * Export the eraser item to a JSON object.
   *
   * @returns The exported eraser item.
   */
  public override export(): ExportedWhiteboardItem<EraserItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        path: this.path,
        options: this.options,
      },
    };
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This doesn't override other properties that are not passed in.
   *
   * @param item item with the properties to update.
   */
  public override partialUpdate(item: Partial<EraserItemType>): void {
    this.outline = null;
    this.path = item.path ? pointsOf(item.path) : this.path;
    this.options = item.options ? eraserOptions(item.options) : this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: EraserItemType): void {
    this.outline = null;
    this.path = pointsOf(item.path);
    this.options = eraserOptions(item.options);
  }

  /**
   * Draw the eraser item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    if (!this.outline) {
      const outlinePoints = getStroke(this.path, this.options);
      this.outline = new Path2D(getSvgPathFromStroke(outlinePoints));
    }
    const outline = this.outline;
    drawInWorld(context, (canvas) => {
      canvas.fillStyle = themeColor(context, this.options.color);
      canvas.fill(outline);
    });
  }

  /**
   * Get the item's options.
   */
  public getOptions(): EraserItemOptions {
    return this.options;
  }

  /**
   * Set the item's options.
   *
   * @param options The new options.
   */
  public setOptions(options: EraserItemOptions): void {
    this.outline = null;
    this.options = options;
  }

  /**
   * Update the item's options.
   */
  public updateOptions(options: Partial<EraserItemOptions>): void {
    this.outline = null;
    this.options = {
      ...this.options,
      ...options,
    };
  }

  /**
   * Get the bounding box of the item.
   */
  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const strokeWidth = this.options.size ?? 1;
    const halfStrokeWidth = strokeWidth / 2;

    // The path is replaced (never changed in place) on every change: its box
    // is kept until then, as it is asked for on every frame and pointer move.
    if (this.pathBounds?.path !== this.path) {
      this.pathBounds = { path: this.path, box: pointsBounds(this.path) };
    }
    const bounds = this.pathBounds.box;
    const minX = bounds.x - halfStrokeWidth;
    const minY = bounds.y - halfStrokeWidth;
    const maxX = bounds.x + bounds.width + halfStrokeWidth;
    const maxY = bounds.y + bounds.height + halfStrokeWidth;

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  /**
   * Return the relative move operation of the item.
   * The operation is the partial update that needs to be done to move the item.
   *
   * @param dx The amount to move in the x direction.
   * @param dy The amount to move in the y direction.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public override relativeMoveOperation(
    dx: number,
    dy: number
  ): Partial<EraserItemType> | null {
    return {
      path: this.path.map(({ x, y }) => ({
        x: x + dx,
        y: y + dy,
      })),
    };
  }
}
