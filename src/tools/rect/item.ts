import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../../lib/item";
import {
  DrawingContext,
  ResizeHandle,
  RoughCanvasOptions,
} from "../../lib/types";
import type { Drawable } from "roughjs/bin/core";
import { drawInWorld } from "../../lib/canvas";
import {
  coordinate,
  object,
  roughOptions,
  type Validator,
} from "../../lib/validate";

export const RECT_ITEM_TYPE = "rect";

/**
 * The shape of a rect item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const RECT_DATA: Validator = object({
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  options: roughOptions,
});

export const itemBuilder = (item: RectItemType, id?: string) =>
  new RectItem(item, id);

/**
 * Type for a rect item.
 */
export interface RectItemType extends WhiteboardItemType {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  options: RoughCanvasOptions;
}

/**
 * Class for a rect item.
 */
export class RectItem extends WhiteboardItem<RectItemType> {
  private x1: number;
  private x2: number;
  private y1: number;
  private y2: number;
  private options: RoughCanvasOptions;

  /**
   * The shape built by Rough.js in world coordinates, drawn on every frame
   * under the current pan and zoom. Built on first draw, dropped whenever the
   * item changes.
   */
  private drawable: Drawable | null = null;

  constructor(item: RectItemType, id?: string) {
    super(item, id);

    this.x1 = item.x1;
    this.x2 = item.x2;
    this.y1 = item.y1;
    this.y2 = item.y2;
    this.options = item.options;
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return RECT_ITEM_TYPE;
  }

  /**
   * Export the rect item to a JSON object.
   *
   * @returns The exported rect item.
   */
  public override export(): ExportedWhiteboardItem<RectItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        x1: this.x1,
        x2: this.x2,
        y1: this.y1,
        y2: this.y2,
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
  public override partialUpdate(item: Partial<RectItemType>): void {
    this.drawable = null;
    this.x1 = item.x1 ?? this.x1;
    this.x2 = item.x2 ?? this.x2;
    this.y1 = item.y1 ?? this.y1;
    this.y2 = item.y2 ?? this.y2;
    this.options = item.options ?? this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: RectItemType): void {
    this.drawable = null;
    this.x1 = item.x1;
    this.x2 = item.x2;
    this.y1 = item.y1;
    this.y2 = item.y2;
    this.options = item.options;
  }

  /**
   * Draw the rect item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    if (!this.drawable) {
      const { x1, y1, x2, y2 } = this;
      // Keep the stroke inside the bounding box.
      const strokeWidth = this.options.strokeWidth || 0;
      this.drawable = context.roughCanvas.generator.rectangle(
        Math.min(x1, x2) + strokeWidth / 2,
        Math.min(y1, y2) + strokeWidth / 2,
        Math.abs(x2 - x1) - strokeWidth,
        Math.abs(y2 - y1) - strokeWidth,
        { hachureGap: 6, fillWeight: 1, ...this.options }
      );
    }
    const drawable = this.drawable;
    drawInWorld(context, () => context.roughCanvas.draw(drawable));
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
  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const { x1, y1, x2, y2 } = this;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    const width = Math.abs(x2 - x1);
    const height = Math.abs(y2 - y1);

    return {
      x: minX,
      y: minY,
      width: width,
      height: height,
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
  ): Partial<RectItemType> | null {
    return {
      x1: this.x1 + dx,
      x2: this.x2 + dx,
      y1: this.y1 + dy,
      y2: this.y2 + dy,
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
  ): Partial<RectItemType> | null {
    switch (name) {
      case "point-1":
        return {
          x1: this.x1 + dx,
          y1: this.y1 + dy,
        };
      case "point-2":
        return {
          x2: this.x2 + dx,
          y2: this.y2 + dy,
        };
      default:
        return null;
    }
  }

  public override getResizeHandles(): ResizeHandle[] {
    return [
      { x: this.x1, y: this.y1, name: "point-1" },
      { x: this.x2, y: this.y2, name: "point-2" },
    ];
  }
}
