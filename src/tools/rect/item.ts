import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  TWO_POINT_DATA,
  TwoPointItem,
  type TwoPointItemType,
} from "../../lib/twoPointItem";
import type { BoundingRect } from "../../lib/types";
import type { Validator } from "../../lib/validate";

export const RECT_ITEM_TYPE = "rect";

/**
 * The shape of a rect item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const RECT_DATA: Validator = TWO_POINT_DATA;

export const itemBuilder = (item: RectItemType, id?: string) =>
  new RectItem(item, id);

/**
 * Type for a rect item: two opposite corners.
 */
export interface RectItemType extends TwoPointItemType {}

/**
 * Class for a rect item.
 */
export class RectItem extends TwoPointItem<RectItemType> {
  public override getType(): string {
    return RECT_ITEM_TYPE;
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  public override resizeToBox(box: BoundingRect): Partial<RectItemType> {
    return this.fitToBox(box);
  }

  protected override buildDrawables(generator: RoughGenerator): Drawable[] {
    const { x1, y1, x2, y2 } = this;
    // Keep the stroke inside the bounding box.
    const strokeWidth = this.options.strokeWidth || 0;
    return [
      generator.rectangle(
        Math.min(x1, x2) + strokeWidth / 2,
        Math.min(y1, y2) + strokeWidth / 2,
        Math.abs(x2 - x1) - strokeWidth,
        Math.abs(y2 - y1) - strokeWidth,
        { hachureGap: 6, fillWeight: 1, ...this.options }
      ),
    ];
  }
}
