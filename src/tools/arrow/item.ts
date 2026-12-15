import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  SEGMENT_DATA,
  SegmentItem,
  type SegmentItemType,
} from "../../lib/segmentItem";
import { endTangentFrom } from "../../lib/curve";
import type { BoundingRect, Point, RoughCanvasOptions } from "../../lib/types";
import type { Validator } from "../../lib/validate";
import { distanceToSegment } from "../../lib/geometry";

export const ARROW_ITEM_TYPE = "arrow";

/**
 * The shape of an arrow item's data, checked when an item comes from outside
 * the board (an import, a peer's change) before it is built.
 */
export const ARROW_DATA: Validator = SEGMENT_DATA;

/** Base length of the arrowhead barbs, in world units. */
const HEAD_BASE_LENGTH = 12;

/** How much each unit of stroke width lengthens the arrowhead barbs. */
const HEAD_STROKE_FACTOR = 2;

/** Angle between the shaft and each arrowhead barb, in radians. */
const HEAD_ANGLE = Math.PI / 7;

export const itemBuilder = (item: ArrowItemType, id?: string) =>
  new ArrowItem(item, id);

/**
 * Type for an arrow item: its start, its end (where the head is), and the
 * bends it curves through.
 */
export interface ArrowItemType extends SegmentItemType {}

/**
 * Class for an arrow item: a line with an arrowhead at its end point.
 */
export class ArrowItem extends SegmentItem<ArrowItemType> {
  public override getType(): string {
    return ARROW_ITEM_TYPE;
  }

  public override getSelectionPath(): Point[] {
    return this.segment();
  }

  /**
   * The two arrowhead barb tips, in world coordinates.
   *
   * The head sits at the end point and points along the end of the shaft
   * (straight, or curved). Its
   * size grows a bit with the stroke width, but it does not depend on the zoom
   * level, so it can be expressed in world units. Returns an empty list when
   * the arrow is too short to have a meaningful direction.
   */
  private getHeadPoints(): Point[] {
    const from = endTangentFrom(this.allPoints());
    const dx = this.x2 - from.x;
    const dy = this.y2 - from.y;
    if (dx === 0 && dy === 0) {
      return [];
    }

    const strokeWidth = this.options.strokeWidth ?? 1;
    const headLength = HEAD_BASE_LENGTH + strokeWidth * HEAD_STROKE_FACTOR;
    const angle = Math.atan2(dy, dx);

    return [
      {
        x: this.x2 - headLength * Math.cos(angle - HEAD_ANGLE),
        y: this.y2 - headLength * Math.sin(angle - HEAD_ANGLE),
      },
      {
        x: this.x2 - headLength * Math.cos(angle + HEAD_ANGLE),
        y: this.y2 - headLength * Math.sin(angle + HEAD_ANGLE),
      },
    ];
  }

  protected override buildDrawables(generator: RoughGenerator): Drawable[] {
    const { x2, y2 } = this;
    const options: RoughCanvasOptions = {
      ...this.options,
      strokeWidth: this.options.strokeWidth ?? 1,
    };
    return [
      // The shaft…
      this.shaft(generator, options),
      // …and the arrowhead at the end point, along the shaft direction.
      ...this.getHeadPoints().map(({ x, y }) =>
        generator.line(x2, y2, x, y, options)
      ),
    ];
  }

  /**
   * Everything that gets drawn: the shaft, the arrowhead (which can stick out
   * well beyond the shaft, e.g. on both sides of a horizontal arrow) and the
   * stroke that straddles them.
   */
  public override getBoundingBox(): BoundingRect {
    return this.strokedBoxAround([...this.segment(), ...this.getHeadPoints()]);
  }

  /**
   * An arrow is only "touched" when the eraser gets close to the shaft or to
   * the barbs of its head (which reach well past the shaft on a thick
   * arrow), not merely to its bounding box.
   */
  public override isHitByEraser(x: number, y: number, radius: number): boolean {
    const end = { x: this.x2, y: this.y2 };
    const reach = radius + this.halfStrokeWidth();
    return (
      this.isSegmentHitByEraser(x, y, radius) ||
      this.getHeadPoints().some(
        (tip) => distanceToSegment({ x, y }, end, tip) <= reach
      )
    );
  }
}
