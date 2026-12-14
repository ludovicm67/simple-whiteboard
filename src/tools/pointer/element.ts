import { WhiteboardElement } from "../../lib/element";
import { PointerTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new PointerTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-pointer")
export class PointerElement extends WhiteboardElement<PointerTool> {
  constructor() {
    super(toolBuilder);
  }
}
