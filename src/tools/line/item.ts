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
import { distanceToSegment } from "../../lib/geometry";
import {
  coordinate,
  object,
  roughOptions,
  type Validator,
} from "../../lib/validate";

export const LINE_ITEM_TYPE = "line";

/**
 * The shape of a line item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const LINE_DATA: Validator = object({
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  options: roughOptions,
});

export const itemBuilder = (item: LineItemType, id?: string) =>
  new LineItem(item, id);

/**
 * Type for a line item.
 */
export interface LineItemType extends WhiteboardItemType {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  options: RoughCanvasOptions;
}

/**
 * Class for a line item.
 */
export class LineItem extends WhiteboardItem<LineItemType> {
  private x1: number;
  private y1: number;
  private x2: number;
  private y2: number;
  private options: RoughCanvasOptions;

  /**
   * The shape built by Rough.js in world coordinates, drawn on every frame
   * under the current pan and zoom. Built on first draw, dropped whenever the
   * item changes.
   */
  private drawable: Drawable | null = null;

  constructor(item: LineItemType, id?: string) {
    super(item, id);

    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.options = item.options;
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return LINE_ITEM_TYPE;
  }

  /**
   * Export the line item to a JSON object.
   *
   * @returns The exported line item.
   */
  public override export(): ExportedWhiteboardItem<LineItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        x1: this.x1,
        y1: this.y1,
        x2: this.x2,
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
  public override partialUpdate(item: Partial<LineItemType>): void {
    this.drawable = null;
    this.x1 = item.x1 ?? this.x1;
    this.y1 = item.y1 ?? this.y1;
    this.x2 = item.x2 ?? this.x2;
    this.y2 = item.y2 ?? this.y2;
    this.options = item.options ?? this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: LineItemType): void {
    this.drawable = null;
    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.options = item.options;
  }

  /**
   * Draw the line item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    if (!this.drawable) {
      this.drawable = context.roughCanvas.generator.line(
        this.x1,
        this.y1,
        this.x2,
        this.y2,
        this.options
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
   *
   * The stroke straddles the segment, so half of its width is added on every
   * side: without it a thick horizontal (or vertical) line would get a
   * zero-height (or zero-width) box that the stroke overflows.
   */
  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const halfStrokeWidth = (this.options.strokeWidth ?? 1) / 2;
    const minX = Math.min(this.x1, this.x2) - halfStrokeWidth;
    const minY = Math.min(this.y1, this.y2) - halfStrokeWidth;
    const maxX = Math.max(this.x1, this.x2) + halfStrokeWidth;
    const maxY = Math.max(this.y1, this.y2) + halfStrokeWidth;

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  /**
   * A line is only "touched" when the eraser gets close to the segment itself,
   * not merely to its (possibly large and mostly empty) bounding box.
   */
  public override isHitByEraser(
    x: number,
    y: number,
    radius: number
  ): boolean {
    const halfStroke = (this.options.strokeWidth ?? 1) / 2;
    const dist = distanceToSegment(
      { x, y },
      { x: this.x1, y: this.y1 },
      { x: this.x2, y: this.y2 }
    );
    return dist <= radius + halfStroke;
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
  ): Partial<LineItemType> | null {
    return {
      x1: this.x1 + dx,
      y1: this.y1 + dy,
      x2: this.x2 + dx,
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
  ): Partial<LineItemType> | null {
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
