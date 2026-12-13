import { WhiteboardElement } from "../../lib/element";
import { MoveTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new MoveTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-move")
export class MoveElement extends WhiteboardElement<MoveTool> {
  constructor() {
    super(toolBuilder);
  }
}
