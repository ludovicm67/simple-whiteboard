import { WhiteboardElement } from "../../lib/element";
import { PenTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new PenTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-pen")
export class PenElement extends WhiteboardElement<PenTool> {
  constructor() {
    super(toolBuilder);
  }
}
