import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import { MoveItem } from "./item";

export const MOVE_TOOL_NAME = "move";

export class MoveTool extends WhiteboardTool<MoveItem> {
  private originX: number | null = null;
  private originY: number | null = null;

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg("Move"))}`;
  }

  /**
   * Get the name of the tool.
   * It's the name that will be used to identify the tool internally.
   * It should be unique.
   * By default, it returns the tag name of the tool in lowercase.
   *
   * @returns The name of the tool.
   */
  public override getName(): string {
    return MOVE_TOOL_NAME;
  }

  public override handleDrawingStart(x: number, y: number): void {
    this.originX = x;
    this.originY = y;

    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("grab");
  }

  public override handleDrawingMove(x: number, y: number): void {
    if (this.originX === null || this.originY === null) {
      return;
    }

    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("grabbing");
    // Pan the view itself, like middle-click and wheel panning do. The offset
    // is only the canvas centre: it is recomputed on resize, so a pan stored
    // there would be lost (and the view would jump) as soon as the window
    // changed size.
    const coords = whiteboard.getCoordsContext();
    const { x: panX, y: panY } = coords.getCoords();
    coords.setCoords(panX + x - this.originX, panY + y - this.originY);

    this.originX = x;
    this.originY = y;
  }

  public override handleDrawingEnd(): void {
    this.originX = null;
    this.originY = null;

    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("grab");
  }

  public override onToolSelected(): void {
    super.onToolSelected();
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("grab");
  }

  public override onToolUnselected(): void {
    super.onToolUnselected();
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("default");
  }
}
