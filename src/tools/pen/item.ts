import getStroke from "perfect-freehand";
import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  RotatableItemType,
} from "../../lib/item";
import { BoundingRect, DrawingContext, ResizeHandle } from "../../lib/types";
import { mapPoint, padBox } from "../../lib/selectionBox";
import { drawInWorld, themeColor } from "../../lib/canvas";
import { fillableStroke } from "../../lib/freehand";
import { getSvgPathFromStroke } from "../../lib/svg";
import {
  distance,
  distanceToSegment,
  pointsBounds,
  type Rect,
} from "../../lib/geometry";
import {
  angle,
  number,
  object,
  optional,
  string,
  type Validator,
  pick,
  pointsOf,
  strokePath,
} from "../../lib/validate";

export const PEN_ITEM_TYPE = "pen";

/**
 * The shape of a pen item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const PEN_DATA: Validator = fillableStroke(
  object({
    rotation: optional(angle),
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

export const itemBuilder = (item: PenItemType, id?: string) =>
  new PenItem(item, id);

/** The options the item keeps (see `pick`). */
const PEN_OPTION_KEYS: (keyof PenItemOptions)[] = [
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
const penOptions = (options: PenItemOptions): PenItemOptions => ({
  ...{ color: "#000000" },
  ...pick(options, PEN_OPTION_KEYS),
});

export interface PenItemOptions {
  color: string;
  size: number;
  smoothing?: number;
  thinning?: number;
  streamline?: number;
}

/**
 * Type for a pen item.
 */
export interface PenItemType extends RotatableItemType {
  path: { x: number; y: number }[];
  options: PenItemOptions;
}

/**
 * Class for a pen item.
 */
/**
 * The smallest extent (in world units) a resized path keeps on each axis.
 *
 * A box squeezed thinner than the stroke leaves no room for the path inside
 * it. Flattening the path to nothing would lose its shape for good: every
 * point on the same line, with nothing left to scale back up. A sliver keeps
 * the points apart, so growing the box again brings the shape back.
 */
const MIN_PATH_EXTENT = 0.01;

/** An extent of at least `MIN_PATH_EXTENT`, kept centred where it was. */
const keepExtent = <P extends "x" | "y", S extends "width" | "height">(
  start: number,
  size: number,
  position: P,
  extent: S
): Record<P | S, number> => {
  const kept = Math.max(size, MIN_PATH_EXTENT);
  return {
    [position]: start + (size - kept) / 2,
    [extent]: kept,
  } as Record<P | S, number>;
};

export class PenItem extends WhiteboardItem<PenItemType> {
  private path: { x: number; y: number }[];
  private pathBounds: {
    path: { x: number; y: number }[];
    box: Rect;
  } | null = null;
  private options: PenItemOptions;

  /**
   * The stroke outline in world coordinates, drawn on every frame under the
   * current pan and zoom. Built on first draw, dropped whenever the item
   * changes.
   */
  private outline: Path2D | null = null;

  constructor(item: PenItemType, id?: string) {
    super(item, id);

    this.path = pointsOf(item.path);
    this.options = penOptions(item.options);
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return PEN_ITEM_TYPE;
  }

  public override canRotate(): boolean {
    return true;
  }

  /**
   * Export the pen item to a JSON object.
   *
   * @returns The exported pen item.
   */
  public override export(): ExportedWhiteboardItem<PenItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        ...this.rotationData(),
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
  public override partialUpdate(item: Partial<PenItemType>): void {
    this.applyRotation(item, false);
    this.outline = null;
    this.path = item.path ? pointsOf(item.path) : this.path;
    this.options = item.options
      ? penOptions(item.options)
      : this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: PenItemType): void {
    this.applyRotation(item, true);
    this.outline = null;
    this.path = pointsOf(item.path);
    this.options = penOptions(item.options);
  }

  /**
   * Draw the pen item.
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
  public getOptions(): PenItemOptions {
    return this.options;
  }

  /**
   * Set the item's options.
   *
   * @param options The new options.
   */
  public setOptions(options: PenItemOptions): void {
    this.outline = null;
    this.options = options;
  }

  /**
   * Update the item's options.
   */
  public updateOptions(options: Partial<PenItemOptions>): void {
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
   * A freehand stroke is only "touched" when the eraser gets close to the drawn
   * path, not merely to its bounding box. We test the eraser circle against
   * each segment of the path.
   */
  public override isHitByEraser(
    x: number,
    y: number,
    radius: number
  ): boolean {
    const threshold = radius + (this.options.size ?? 1) / 2;
    const point = { x, y };

    // A single-point stroke has no segment: test the point itself.
    if (this.path.length === 1) {
      return distance(point, this.path[0]) <= threshold;
    }

    for (let i = 0; i < this.path.length - 1; i++) {
      if (distanceToSegment(point, this.path[i], this.path[i + 1]) <= threshold) {
        return true;
      }
    }
    return false;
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
  ): Partial<PenItemType> | null {
    return {
      path: this.path.map(({ x, y }) => ({
        x: x + dx,
        y: y + dy,
      })),
    };
  }

  /**
   * Could the item be resized?
   * This is used to determine if the item should be resizable.
   */
  public isResizable(): boolean {
    return true;
  }

  /**
   * Return the relative resize operation of the item.
   * The operation is the partial update that needs to be done to resize the item.
   *
   * @param dx The amount to move in the x direction.
   * @param dy The amount to move in the y direction.
   * @param name The resize handle name.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public override relativeResizeOperation(
    dx: number,
    dy: number,
    name: string
  ): Partial<PenItemType> | null {
    const boundingBox = this.getBoundingBox();
    if (!boundingBox) {
      return null;
    }
    const { x, y, width, height } = boundingBox;
    const newWidth = width + dx;
    const newHeight = height + dy;
    const ratioX = newWidth / width;
    const ratioY = newHeight / height;

    const newPath = this.path.map(({ x: pointX, y: pointY }) => ({
      x: x + (pointX - x) * ratioX,
      y: y + (pointY - y) * ratioY,
    }));

    switch (name) {
      case "bottom-right":
        return {
          path: newPath,
        };
      default:
        return null;
    }
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  /**
   * Scale the path to the new box. The box includes half of the stroke on
   * every side, which keeps its width: only the path inside is scaled.
   */
  public override resizeToBox(box: BoundingRect): Partial<PenItemType> | null {
    const current = this.getBoundingBox();
    if (!current) {
      return null;
    }
    const half = (this.options.size ?? 1) / 2;
    const from = padBox(current, -half);
    const to = padBox(box, -half);
    return {
      path: this.path.map((point) =>
        mapPoint(point, from, {
          ...to,
          ...keepExtent(to.x, to.width, "x", "width"),
          ...keepExtent(to.y, to.height, "y", "height"),
        })
      ),
    };
  }

  public override getResizeHandles(): ResizeHandle[] {
    const boundingBox = this.getBoundingBox();
    if (!boundingBox) {
      return [];
    }
    const { x, y, width, height } = boundingBox;
    return [{ x: x + width, y: y + height, name: "bottom-right" }];
  }
}
