import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import { MoveItem } from "./item";
import type { Point } from "../../lib/types";

export const MOVE_TOOL_NAME = "move";

/** How far (in pixels) the pointer may move for a press to count as a click. */
const CLICK_TOLERANCE = 4;

export class MoveTool extends WhiteboardTool<MoveItem> {
  private originX: number | null = null;
  private originY: number | null = null;
  // Where the press started (on the board, and in the view), until the
  // pointer moves away from it: a click centres the view there, as an
  // alternative to dragging.
  private pressedAt: { world: Point; view: Point; zoom: number } | null = null;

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
   * It is also the type of the items the tool draws.
   *
   * @returns The name of the tool.
   */
  public override getName(): string {
    return MOVE_TOOL_NAME;
  }

  /** The tool draws no items: one claiming to be of its type is refused. */
  public override validateData(_data: unknown): string | null {
    return "the move tool draws no items";
  }

  public override handleDrawingStart(x: number, y: number): void {
    // A second finger joining in makes it a pinch, not a click.
    const pressed = this.originX !== null;
    this.originX = x;
    this.originY = y;

    const whiteboard = this.getSimpleWhiteboardInstance();
    const coords = whiteboard.getCoordsContext();
    this.pressedAt = pressed
      ? null
      : {
          world: coords.convertFromCanvas(x, y),
          view: { x, y },
          zoom: coords.getZoom(),
        };
    whiteboard.setCursor("grab");
  }

  public override handleDrawingMove(x: number, y: number): void {
    if (this.originX === null || this.originY === null) {
      return;
    }

    if (
      this.pressedAt &&
      Math.hypot(x - this.pressedAt.view.x, y - this.pressedAt.view.y) >
        CLICK_TOLERANCE
    ) {
      this.pressedAt = null;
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

    // A click (no drag): bring the point clicked to the middle of the view.
    const pressedAt = this.pressedAt;
    this.pressedAt = null;
    const coords = whiteboard.getCoordsContext();
    if (pressedAt && pressedAt.zoom === coords.getZoom()) {
      const area = whiteboard.getClearViewRect();
      const at = coords.convertToCanvas(pressedAt.world.x, pressedAt.world.y);
      const { x, y } = coords.getCoords();
      coords.setCoords(
        x + (area.left + area.right) / 2 - at.x,
        y + (area.top + area.bottom) / 2 - at.y
      );
    }
  }

  /** A pinch, not a click: the view stays where the pinch left it. */
  public override handleDrawingCancel(): void {
    this.pressedAt = null;
    this.handleDrawingEnd();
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
