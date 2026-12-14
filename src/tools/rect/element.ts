import { WhiteboardElement } from "../../lib/element";
import { RectTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new RectTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-rect")
export class RectElement extends WhiteboardElement<RectTool> {
  constructor() {
    super(toolBuilder);
  }
}
