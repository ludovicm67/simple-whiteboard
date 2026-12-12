import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  TWO_POINT_DATA,
  TwoPointItem,
  type TwoPointItemType,
} from "../../lib/twoPointItem";
import type { BoundingRect, Point } from "../../lib/types";
import type { Validator } from "../../lib/validate";

export const LINE_ITEM_TYPE = "line";

/**
 * The shape of a line item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const LINE_DATA: Validator = TWO_POINT_DATA;

export const itemBuilder = (item: LineItemType, id?: string) =>
  new LineItem(item, id);

/**
 * Type for a line item: its two ends.
 */
export interface LineItemType extends TwoPointItemType {}

/**
 * Class for a line item.
 */
export class LineItem extends TwoPointItem<LineItemType> {
  public override getType(): string {
    return LINE_ITEM_TYPE;
  }

  public override getSelectionPath(): Point[] {
    return this.segment();
  }

  protected override buildDrawables(generator: RoughGenerator): Drawable[] {
    return [generator.line(this.x1, this.y1, this.x2, this.y2, this.options)];
  }

  /**
   * The segment, widened by the stroke that straddles it.
   */
  public override getBoundingBox(): BoundingRect {
    return this.strokedBoxAround([
      { x: this.x1, y: this.y1 },
      { x: this.x2, y: this.y2 },
    ]);
  }

  /**
   * A line is only "touched" when the eraser gets close to the segment itself,
   * not merely to its (possibly large and mostly empty) bounding box.
   */
  public override isHitByEraser(x: number, y: number, radius: number): boolean {
    return this.isSegmentHitByEraser(x, y, radius);
  }
}
