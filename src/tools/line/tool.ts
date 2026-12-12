import { SimpleWhiteboard } from "../../simple-whiteboard";
import { ShapeTool, twoPointStart } from "../../lib/shapeTool";
import type { Point, RoughCanvasOptions } from "../../lib/types";
import { LineItem, LINE_DATA, type LineItemType } from "./item";

export const LINE_TOOL_NAME = "line";

/**
 * Draws a line by dragging from one end to the other.
 */
export class LineTool extends ShapeTool<LineItem> {
  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: LineItemType, id?: string) => LineItem
  ) {
    super(simpleWhiteboardInstance, itemBuilder, {
      name: LINE_TOOL_NAME,
      icon: "Minus",
      data: LINE_DATA,
      defaults: { stroke: "#000000", strokeWidth: 1 },
      fill: false,
    });
  }

  /** A line across the middle of the view. */
  public override keyboardGesture(center: Point): [Point, Point] {
    return [
      { x: center.x - 80, y: center.y },
      { x: center.x + 80, y: center.y },
    ];
  }

  protected override startShape(start: Point, options: RoughCanvasOptions) {
    return twoPointStart(start, options);
  }

  protected override dragShape(_item: LineItem, point: Point) {
    return { x2: point.x, y2: point.y };
  }
}
