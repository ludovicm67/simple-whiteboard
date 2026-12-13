import { WhiteboardElement } from "../../lib/element";
import { ClearTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new ClearTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-clear")
export class ClearElement extends WhiteboardElement<ClearTool> {
  constructor() {
    super(toolBuilder);
  }
}
