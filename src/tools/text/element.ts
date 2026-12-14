import { WhiteboardElement } from "../../lib/element";
import { TextTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new TextTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-text")
export class TextElement extends WhiteboardElement<TextTool> {
  constructor() {
    super(toolBuilder);
  }
}
