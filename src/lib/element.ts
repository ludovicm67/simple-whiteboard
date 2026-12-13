import { LitElement } from "lit";
import { SimpleWhiteboard } from "../simple-whiteboard";
import { WhiteboardTool, WhiteboardToolBuilder } from "./tool";
import { WhiteboardItem, WhiteboardItemType } from "./item";
import { findParentWhiteboard } from "./dom";

export interface WhiteboardElementInterface {}

export abstract class WhiteboardElement<
    ToolType extends WhiteboardTool<WhiteboardItem<WhiteboardItemType>>
  >
  extends LitElement
  implements WhiteboardElementInterface
{
  private simpleWhiteboardInstance?: SimpleWhiteboard;
  private toolBuilder: WhiteboardToolBuilder<ToolType>;
  /** The tool, once the element is in a board; see `getTool()`. */
  protected tool?: ToolType;

  constructor(toolBuilder: WhiteboardToolBuilder<ToolType>) {
    super();

    this.toolBuilder = toolBuilder;
  }

  /**
   * Get the `SimpleWhiteboard` instance.
   *
   * @returns The current `SimpleWhiteboard` instance.
   */
  public getSimpleWhiteboardInstance(): SimpleWhiteboard {
    if (!this.simpleWhiteboardInstance) {
      throw new Error("The SimpleWhiteboard instance is not available yet.");
    }

    return this.simpleWhiteboardInstance;
  }

  /**
   * Get the tool instance.
   *
   * @returns The current tool instance.
   */
  public getTool(): ToolType {
    if (!this.tool) {
      throw new Error("The tool instance is not available yet.");
    }

    return this.tool;
  }

  /**
   * Get the nearest `SimpleWhiteboard` element as parent.
   *
   * @returns The nearest `SimpleWhiteboard` element or `null` if not found.
   */
  protected lookupSimpleWhiteboardInstance(): SimpleWhiteboard | null {
    return findParentWhiteboard(this);
  }

  /**
   * The tool registers with the board it is placed in as soon as it is
   * connected, so it is there before the board fires `ready`. Outside a
   * board, it waits until it is placed in one.
   */
  connectedCallback(): void {
    super.connectedCallback();
    const board = this.lookupSimpleWhiteboardInstance();
    if (!board) {
      return;
    }
    // The tool belongs to one board: moved to another, it is built again.
    if (board !== this.simpleWhiteboardInstance || !this.tool) {
      this.simpleWhiteboardInstance = board;
      this.tool = this.toolBuilder(board);
      // So that a subclass applies its settings to the new tool.
      this.requestUpdate();
    }
    if (board.getToolInstance(this.tool.getName()) !== this.tool) {
      board.registerTool(this.tool);
    }
  }

  /**
   * Taken out of its board, the tool leaves it. When the whole board is
   * taken out of the page (moved elsewhere), the tool stays registered, so
   * the board keeps working while it is detached and once it is back.
   */
  disconnectedCallback(): void {
    super.disconnectedCallback();
    const board = this.simpleWhiteboardInstance;
    if (this.tool && board?.isConnected) {
      board.unregisterTool(this.tool);
    }
  }
}
