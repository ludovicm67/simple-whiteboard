import { v4 as uuidv4 } from "uuid";
import type {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../lib/item";
import type { Point } from "../lib/types";
import { groupBox } from "../lib/group";
import type { SimpleWhiteboard } from "../simple-whiteboard";

type Item = WhiteboardItem<WhiteboardItemType>;
type Exported = ExportedWhiteboardItem<WhiteboardItemType>;

/**
 * How far (in canvas pixels) a duplicate is placed from what it copies, and
 * each paste from the previous one, so the copies never hide each other.
 */
export const COPY_OFFSET = 16;

/**
 * What was copied last, shared by every board on the page so items can be
 * copied from one board to another: the copied items, and how many offsets
 * the next paste is shifted by.
 */
let clipboard: { items: Exported[]; pastes: number } | null = null;

/**
 * Copy, cut, paste and duplicate the selected items.
 *
 * Copies are made from exported items under new ids, so they are independent
 * of what they copy (and of the board they came from).
 */
export class ClipboardController {
  constructor(private readonly board: SimpleWhiteboard) {}

  /** Whether there is something to paste. */
  canPaste(): boolean {
    return clipboard !== null && clipboard.items.length > 0;
  }

  /**
   * Copy the selected items.
   *
   * @returns How many items were copied.
   */
  copy(): number {
    const items = this.board.getSelectedItems();
    if (items.length === 0) {
      return 0;
    }
    // The first paste lands a little away from the copied items.
    clipboard = {
      items: items.map((item) => structuredClone(item.export())),
      pastes: 1,
    };
    return items.length;
  }

  /**
   * Copy the selected items, then remove them (as one undo step).
   *
   * @returns How many items were cut.
   */
  cut(): number {
    const count = this.copy();
    if (count === 0 || !clipboard) {
      return 0;
    }
    // They are gone: the first paste puts them back where they were.
    clipboard.pastes = 0;
    this.board.removeItemsByIds(this.board.getSelectedItemIds(), true);
    return count;
  }

  /**
   * Add a copy of the clipboard to the board, and select it. Centred on
   * `at` when given (e.g. where the context menu was opened), otherwise a
   * little further away from the copied items at each paste.
   *
   * @returns The ids of the new items.
   */
  paste(at?: Point): string[] {
    if (!clipboard) {
      return [];
    }
    const items = this.build(clipboard.items);
    const box = groupBox(items);
    if (!box) {
      return [];
    }
    if (at) {
      return this.place(
        items,
        at.x - (box.x + box.width / 2),
        at.y - (box.y + box.height / 2)
      );
    }
    const offset = this.offset() * clipboard.pastes;
    clipboard.pastes++;
    return this.place(items, offset, offset);
  }

  /**
   * Add a copy of the selected items next to them, and select it. The
   * clipboard is left as it is.
   *
   * @returns The ids of the new items.
   */
  duplicate(): string[] {
    const exported = this.board
      .getSelectedItems()
      .map((item) => structuredClone(item.export()));
    const offset = this.offset();
    return this.place(this.build(exported), offset, offset);
  }

  /** The offset between copies, in world units at the current zoom. */
  private offset(): number {
    return COPY_OFFSET / this.board.getCoordsContext().getZoom();
  }

  /**
   * Live items built from exported ones, under new ids. Items whose tool is
   * missing on this board, or whose data it refuses, are left out.
   */
  private build(exported: Exported[]): Item[] {
    return exported.flatMap((item) => {
      const tool = this.board.getToolInstance(item.type);
      if (!tool || tool.validateData(item.data)) {
        return [];
      }
      return [tool.import({ ...structuredClone(item), id: uuidv4() })];
    });
  }

  /**
   * Move new items by (`dx`, `dy`), put them on top of the board as one undo
   * step, and select them.
   */
  private place(items: Item[], dx: number, dy: number): string[] {
    if (items.length === 0) {
      return [];
    }
    items.forEach((item) => {
      const update = item.relativeMoveOperation(dx, dy);
      if (update) {
        item.partialUpdate(update);
      }
    });
    // The selection only lasts with the default tool: switching tools clears
    // it.
    const board = this.board;
    if (board.getCurrentTool() !== board.getDefaultToolName()) {
      board.setCurrentTool(board.getDefaultToolName());
    }
    board.batch(() => items.forEach((item) => board.addItem(item, true)));
    const ids = items.map((item) => item.getId());
    board.setSelectedItemIds(ids);
    board.draw();
    return ids;
  }
}
