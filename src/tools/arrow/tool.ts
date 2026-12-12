import { SimpleWhiteboard } from "../../simple-whiteboard";
import { ShapeTool, twoPointStart } from "../../lib/shapeTool";
import type { Point, RoughCanvasOptions } from "../../lib/types";
import { ArrowItem, ARROW_DATA, type ArrowItemType } from "./item";

export const ARROW_TOOL_NAME = "arrow";

/**
 * Draws an arrow by dragging from its start to its head.
 */
export class ArrowTool extends ShapeTool<ArrowItem> {
  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: ArrowItemType, id?: string) => ArrowItem
  ) {
    super(simpleWhiteboardInstance, itemBuilder, {
      name: ARROW_TOOL_NAME,
      icon: "MoveUpRight",
      data: ARROW_DATA,
      defaults: { stroke: "#000000", strokeWidth: 2 },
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

  protected override dragShape(_item: ArrowItem, point: Point) {
    return { x2: point.x, y2: point.y };
  }
}
