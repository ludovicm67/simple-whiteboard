import { WhiteboardElement } from "../../lib/element";
import { property } from "lit/decorators.js";
import { PictureTool } from "./tool";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { itemBuilder } from "./item";
import { defineElement } from "../../lib/dom";

const toolBuilder = (simpleWhiteboardInstance: SimpleWhiteboard) =>
  new PictureTool(simpleWhiteboardInstance, itemBuilder);

@defineElement("simple-whiteboard--tool-picture")
export class PictureElement extends WhiteboardElement<PictureTool> {
  @property({ type: Number })
  public maxWidth = 1200;

  @property({ type: Number })
  public maxHeight = 1200;

  constructor() {
    super(toolBuilder);
  }

  protected updated() {
    // On every update: the tool is built again when the element moves to
    // another board, and there is none outside a board.
    this.tool?.setMaxWidth(this.maxWidth);
    this.tool?.setMaxHeight(this.maxHeight);
  }
}
