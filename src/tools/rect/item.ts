import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import {
  TWO_POINT_DATA,
  TwoPointItem,
  type TwoPointItemType,
} from "../../lib/twoPointItem";
import type { BoundingRect } from "../../lib/types";
import type { Validator } from "../../lib/validate";
import { fillOptions, strokeInside } from "../../lib/canvas";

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
    const boxWidth = Math.abs(x2 - x1);
    const boxHeight = Math.abs(y2 - y1);
    const size = Math.min(boxWidth, boxHeight);
    const stroke = this.options.strokeWidth ?? 1;
    // The stroke stays inside the bounding box, centred on a rectangle inset
    // by half of it (a hairline on a flat box, see `strokeInside`). A box too
    // small for its stroke is filled with the stroke's colour instead: the
    // sides of a stroke half as thick as the box would leave its corners out.
    const solid = size > 0 && stroke > size / 2;
    const strokeWidth = solid ? 0 : strokeInside(stroke, size);
    const width = Math.max(0, boxWidth - strokeWidth);
    const height = Math.max(0, boxHeight - strokeWidth);
    return [
      generator.rectangle(
        (x1 + x2 - width) / 2,
        (y1 + y2 - height) / 2,
        width,
        height,
        solid
          ? {
              ...this.options,
              fill: this.options.stroke || "#000000",
              fillStyle: "solid",
              stroke: "none",
            }
          : { ...fillOptions(this.options, width, height), strokeWidth }
      ),
    ];
  }
}
