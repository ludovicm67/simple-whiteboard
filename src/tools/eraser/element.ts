import { WhiteboardElement } from "../../lib/element";
import { EraserTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new EraserTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-eraser")
export class EraserElement extends WhiteboardElement<EraserTool> {
  constructor() {
    super(toolBuilder);
  }
}
