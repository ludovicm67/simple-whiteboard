import { WhiteboardElement } from "../../lib/element";
import { StickyTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new StickyTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-sticky")
export class StickyElement extends WhiteboardElement<StickyTool> {
  constructor() {
    super(toolBuilder);
  }
}
