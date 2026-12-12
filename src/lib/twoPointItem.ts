import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "./item";
import { drawInWorld, drawRough } from "./canvas";
import { distanceToSegment } from "./geometry";
import { fitPointsToBox } from "./selectionBox";
import type {
  BoundingRect,
  DrawingContext,
  Point,
  ResizeHandle,
  RoughCanvasOptions,
} from "./types";
import {
  coordinate,
  object,
  roughOptions,
  type Validator,
} from "./validate";

/**
 * Data of a shape defined by two points and drawn with Rough.js: a rectangle
 * (two opposite corners), a line or an arrow (its two ends).
 */
export interface TwoPointItemType extends WhiteboardItemType {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  options: RoughCanvasOptions;
}

/** The shape of a two-point item's data, checked for items from outside. */
export const TWO_POINT_DATA: Validator = object({
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  options: roughOptions,
});

/**
 * Base class for the shapes defined by two points: it stores them, moves and
 * resizes them (one handle per point), and draws the Rough.js shapes that
 * `buildDrawables` returns, built once in world coordinates and reused on every
 * frame until the item changes.
 */
export abstract class TwoPointItem<
  T extends TwoPointItemType = TwoPointItemType,
> extends WhiteboardItem<T> {
  protected x1: number;
  protected y1: number;
  protected x2: number;
  protected y2: number;
  protected options: RoughCanvasOptions;

  /**
   * The shapes built by Rough.js in world coordinates, drawn on every frame
   * under the current pan and zoom. Built on first draw, dropped whenever the
   * item changes.
   */
  private drawables: Drawable[] | null = null;

  constructor(item: T, id?: string) {
    super(item, id);
    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.options = item.options;
  }

  /**
   * Build what is drawn for the item, in world coordinates.
   *
   * @param generator The Rough.js generator to build the shapes with.
   */
  protected abstract buildDrawables(generator: RoughGenerator): Drawable[];

  public override export(): ExportedWhiteboardItem<T> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        x1: this.x1,
        y1: this.y1,
        x2: this.x2,
        y2: this.y2,
        options: this.options,
      } as T,
    };
  }

  /**
   * Update the properties that are passed in, keeping the others.
   */
  public override partialUpdate(item: Partial<T>): void {
    this.drawables = null;
    this.x1 = item.x1 ?? this.x1;
    this.y1 = item.y1 ?? this.y1;
    this.x2 = item.x2 ?? this.x2;
    this.y2 = item.y2 ?? this.y2;
    this.options = item.options ?? this.options;
  }

  /**
   * Replace every property with the ones passed in.
   */
  public override update(item: T): void {
    this.drawables = null;
    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.options = item.options;
  }

  public override draw(context: DrawingContext): void {
    if (!this.drawables) {
      this.drawables = this.buildDrawables(context.roughCanvas.generator);
    }
    const drawables = this.drawables;
    drawInWorld(context, () =>
      drawables.forEach((drawable) => drawRough(context, drawable))
    );
  }

  public getOptions(): RoughCanvasOptions {
    return this.options;
  }

  public setOptions(options: RoughCanvasOptions): void {
    this.drawables = null;
    this.options = options;
  }

  public updateOptions(options: Partial<RoughCanvasOptions>): void {
    this.drawables = null;
    this.options = {
      ...this.options,
      ...options,
    };
  }

  /**
   * The box between the two points. Shapes whose stroke or decorations reach
   * beyond it (lines, arrows) widen it.
   */
  public override getBoundingBox(): BoundingRect | null {
    return {
      x: Math.min(this.x1, this.x2),
      y: Math.min(this.y1, this.y2),
      width: Math.abs(this.x2 - this.x1),
      height: Math.abs(this.y2 - this.y1),
    };
  }

  public override relativeMoveOperation(dx: number, dy: number): Partial<T> {
    return {
      x1: this.x1 + dx,
      y1: this.y1 + dy,
      x2: this.x2 + dx,
      y2: this.y2 + dy,
    } as Partial<T>;
  }

  public override isResizable(): boolean {
    return true;
  }

  /**
   * Move the point whose handle is dragged.
   *
   * @param name The handle: `point-1` or `point-2`.
   */
  public override relativeResizeOperation(
    dx: number,
    dy: number,
    name: string
  ): Partial<T> | null {
    switch (name) {
      case "point-1":
        return { x1: this.x1 + dx, y1: this.y1 + dy } as Partial<T>;
      case "point-2":
        return { x2: this.x2 + dx, y2: this.y2 + dy } as Partial<T>;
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

  /** The update that makes the two points span a new box (see \`resizeToBox\`). */
  protected fitToBox(box: BoundingRect): Partial<T> {
    return fitPointsToBox(
      { x1: this.x1, y1: this.y1, x2: this.x2, y2: this.y2 },
      box
    ) as Partial<T>;
  }

  /** The segment between the two points, along which lines are outlined. */
  protected segment(): Point[] {
    return [
      { x: this.x1, y: this.y1 },
      { x: this.x2, y: this.y2 },
    ];
  }

  // --- Helpers for segment-like shapes (lines, arrows) -----------------------

  /** Half of the stroke width, which straddles the geometry on each side. */
  protected halfStrokeWidth(): number {
    return (this.options.strokeWidth ?? 1) / 2;
  }

  /**
   * The box around some points, widened by half of the stroke width on every
   * side: without it a thick horizontal (or vertical) segment would get a
   * zero-height (or zero-width) box that its stroke overflows.
   */
  protected strokedBoxAround(points: { x: number; y: number }[]): BoundingRect {
    const half = this.halfStrokeWidth();
    const xs = points.map(({ x }) => x);
    const ys = points.map(({ y }) => y);
    const minX = Math.min(...xs) - half;
    const minY = Math.min(...ys) - half;
    return {
      x: minX,
      y: minY,
      width: Math.max(...xs) + half - minX,
      height: Math.max(...ys) + half - minY,
    };
  }

  /**
   * Whether the eraser touches the segment between the two points itself, not
   * merely its (possibly large and mostly empty) bounding box.
   */
  protected isSegmentHitByEraser(x: number, y: number, radius: number): boolean {
    const distance = distanceToSegment(
      { x, y },
      { x: this.x1, y: this.y1 },
      { x: this.x2, y: this.y2 }
    );
    return distance <= radius + this.halfStrokeWidth();
  }
}
