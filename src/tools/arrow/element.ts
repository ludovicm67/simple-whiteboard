import { WhiteboardElement } from "../../lib/element";
import { ArrowTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new ArrowTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-arrow")
export class ArrowElement extends WhiteboardElement<ArrowTool> {
  constructor() {
    super(toolBuilder);
  }
}
