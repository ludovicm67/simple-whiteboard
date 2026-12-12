import { SimpleWhiteboard } from "../../simple-whiteboard";
import { ShapeTool, twoPointStart } from "../../lib/shapeTool";
import type { Point, RoughCanvasOptions } from "../../lib/types";
import { RectItem, RECT_DATA, type RectItemType } from "./item";

export const RECT_TOOL_NAME = "rect";

/**
 * Draws a rectangle by dragging from one corner to the opposite one.
 */
export class RectTool extends ShapeTool<RectItem> {
  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: RectItemType, id?: string) => RectItem
  ) {
    super(simpleWhiteboardInstance, itemBuilder, {
      name: RECT_TOOL_NAME,
      icon: "Square",
      data: RECT_DATA,
      defaults: { stroke: "#000000", strokeWidth: 1, fill: "transparent" },
      fill: true,
    });
  }

  protected override startShape(start: Point, options: RoughCanvasOptions) {
    return twoPointStart(start, options);
  }

  protected override dragShape(_item: RectItem, point: Point) {
    return { x2: point.x, y2: point.y };
  }
}
