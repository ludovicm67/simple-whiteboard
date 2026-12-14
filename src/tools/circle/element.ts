import { WhiteboardElement } from "../../lib/element";
import { CircleTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new CircleTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-circle")
export class CircleElement extends WhiteboardElement<CircleTool> {
  constructor() {
    super(toolBuilder);
  }
}
