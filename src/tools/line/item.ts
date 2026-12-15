import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  SEGMENT_DATA,
  SegmentItem,
  type SegmentItemType,
} from "../../lib/segmentItem";
import type { BoundingRect, Point } from "../../lib/types";
import type { Validator } from "../../lib/validate";

export const LINE_ITEM_TYPE = "line";

/**
 * The shape of a line item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const LINE_DATA: Validator = SEGMENT_DATA;

export const itemBuilder = (item: LineItemType, id?: string) =>
  new LineItem(item, id);

/**
 * Type for a line item: its two ends, and the bends it curves through.
 */
export interface LineItemType extends SegmentItemType {}

/**
 * Class for a line item.
 */
export class LineItem extends SegmentItem<LineItemType> {
  public override getType(): string {
    return LINE_ITEM_TYPE;
  }

  public override getSelectionPath(): Point[] {
    return this.segment();
  }

  protected override buildDrawables(generator: RoughGenerator): Drawable[] {
    return [this.shaft(generator, this.options)];
  }

  /**
   * The line, widened by the stroke that straddles it.
   */
  public override getBoundingBox(): BoundingRect {
    return this.strokedBoxAround(this.segment());
  }

  /**
   * A line is only "touched" when the eraser gets close to the line itself,
   * not merely to its (possibly large and mostly empty) bounding box.
   */
  public override isHitByEraser(x: number, y: number, radius: number): boolean {
    return this.isSegmentHitByEraser(x, y, radius);
  }
}
