import { SimpleWhiteboard } from "../../simple-whiteboard";
import { ShapeTool } from "../../lib/shapeTool";
import type { Point, RoughCanvasOptions } from "../../lib/types";
import { CircleItem, CIRCLE_DATA, type CircleItemType } from "./item";

export const CIRCLE_TOOL_NAME = "circle";

/**
 * Draws a circle by dragging from its centre outwards.
 */
export class CircleTool extends ShapeTool<CircleItem> {
  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: CircleItemType, id?: string) => CircleItem
  ) {
    super(simpleWhiteboardInstance, itemBuilder, {
      name: CIRCLE_TOOL_NAME,
      icon: "Circle",
      data: CIRCLE_DATA,
      defaults: { stroke: "#000000", strokeWidth: 1, fill: "transparent" },
      fill: true,
    });
  }

  /** A circle is drawn from its centre. */
  public override keyboardGesture(center: Point): [Point, Point] {
    return [center, { x: center.x + 50, y: center.y }];
  }

  protected override startShape(start: Point, options: RoughCanvasOptions) {
    return { x: start.x, y: start.y, diameter: 0, options };
  }

  protected override dragShape(item: CircleItem, point: Point) {
    const { x, y } = item.export().data;
    return { diameter: Math.hypot(point.x - x, point.y - y) * 2 };
  }
}
