import { WhiteboardElement } from "../../lib/element";
import { LineTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new LineTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-line")
export class LineElement extends WhiteboardElement<LineTool> {
  constructor() {
    super(toolBuilder);
  }
}
