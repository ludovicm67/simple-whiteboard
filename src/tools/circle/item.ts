import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  RotatableItemType,
} from "../../lib/item";
import {
  BoundingRect,
  DrawingContext,
  ResizeHandle,
  RoughCanvasOptions,
} from "../../lib/types";
import type { Drawable } from "roughjs/bin/core";
import { drawInWorld, drawRough, fillOptions } from "../../lib/canvas";
import { distance } from "../../lib/geometry";
import {
  optional,
  angle,
  coordinate,
  MAX_COORDINATE,
  number,
  object,
  roughOptions,
  roughOptionsOf,
  type Validator,
} from "../../lib/validate";

export const CIRCLE_ITEM_TYPE = "circle";

/**
 * The shape of a circle item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const CIRCLE_DATA: Validator = object({
  rotation: optional(angle),
  x: coordinate,
  y: coordinate,
  diameter: number(0, 2 * MAX_COORDINATE),
  options: roughOptions,
});

export const itemBuilder = (item: CircleItemType, id?: string) =>
  new CircleItem(item, id);

/**
 * Type for a circle item.
 */
export interface CircleItemType extends RotatableItemType {
  x: number;
  y: number;
  diameter: number;
  options: RoughCanvasOptions;
}

/**
 * Class for a circle item.
 */
export class CircleItem extends WhiteboardItem<CircleItemType> {
  private x: number;
  private y: number;
  private diameter: number;
  private options: RoughCanvasOptions;

  /**
   * The shape built by Rough.js in world coordinates, drawn on every frame
   * under the current pan and zoom. Built on first draw, dropped whenever the
   * item changes.
   */
  private drawable: Drawable | null = null;

  constructor(item: CircleItemType, id?: string) {
    super(item, id);

    this.x = item.x;
    this.y = item.y;
    this.diameter = item.diameter;
    this.options = roughOptionsOf(item.options);
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return CIRCLE_ITEM_TYPE;
  }

  public override canRotate(): boolean {
    return true;
  }

  /**
   * Export the circle item to a JSON object.
   *
   * @returns The exported circle item.
   */
  public override export(): ExportedWhiteboardItem<CircleItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        ...this.rotationData(),
        x: this.x,
        y: this.y,
        diameter: this.diameter,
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
  public override partialUpdate(item: Partial<CircleItemType>): void {
    this.applyRotation(item, false);
    this.drawable = null;
    this.x = item.x ?? this.x;
    this.y = item.y ?? this.y;
    this.diameter = item.diameter ?? this.diameter;
    this.options = item.options ? roughOptionsOf(item.options) : this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: CircleItemType): void {
    this.applyRotation(item, true);
    this.drawable = null;
    this.x = item.x;
    this.y = item.y;
    this.diameter = item.diameter;
    this.options = roughOptionsOf(item.options);
  }

  /**
   * Draw the circle item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    if (!this.drawable) {
      // Keep the stroke inside the bounding box.
      const strokeWidth = this.options.strokeWidth || 0;
      const diameter = Math.max(0, this.diameter - strokeWidth);
      this.drawable = context.roughCanvas.generator.circle(
        this.x,
        this.y,
        diameter,
        fillOptions(this.options, diameter, diameter)
      );
    }
    const drawable = this.drawable;
    drawInWorld(context, () => drawRough(context, drawable));
  }

  /**
   * Get the item's options.
   */
  public getOptions(): RoughCanvasOptions {
    return this.options;
  }

  /**
   * Set the item's options.
   *
   * @param options The new options.
   */
  public setOptions(options: RoughCanvasOptions): void {
    this.drawable = null;
    this.options = options;
  }

  /**
   * Update the item's options.
   */
  public updateOptions(options: Partial<RoughCanvasOptions>): void {
    this.drawable = null;
    this.options = {
      ...this.options,
      ...options,
    };
  }

  /**
   * Get the bounding box of the item.
   */
  /**
   * Whether the eraser (or the pointer) touches the disc itself, not the
   * corners of the square around it.
   */
  public override isHitByEraser(x: number, y: number, radius: number): boolean {
    return distance({ x, y }, { x: this.x, y: this.y }) <= this.diameter / 2 + radius;
  }

  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const diameter = this.diameter;
    const radius = diameter / 2;

    return {
      x: this.x - radius,
      y: this.y - radius,
      width: diameter,
      height: diameter,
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
  ): Partial<CircleItemType> | null {
    return {
      x: this.x + dx,
      y: this.y + dy,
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
   * @param _dy The amount to move in the y direction.
   * @param name The resize handle name.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public override relativeResizeOperation(
    dx: number,
    _dy: number,
    name: string
  ): Partial<CircleItemType> | null {
    switch (name) {
      case "diameter":
        const diameter = this.diameter + dx * 2;
        if (diameter < 0) {
          return {
            diameter: Math.abs(diameter),
            x: this.x + dx,
          };
        }
        return {
          diameter: diameter,
        };
      default:
        return null;
    }
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  public override keepsAspectRatio(): boolean {
    return true;
  }

  public override resizeToBox(box: BoundingRect): Partial<CircleItemType> {
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      diameter: Math.min(box.width, box.height),
    };
  }

  public override getResizeHandles(): ResizeHandle[] {
    return [{ x: this.x + this.diameter / 2, y: this.y, name: "diameter" }];
  }
}
