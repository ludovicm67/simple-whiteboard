import { clamp } from "../lib/geometry.ts";
import { MAX_ITEMS } from "../lib/validate.ts";
import type { WhiteboardTool } from "../lib/tool";
import type {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../lib/item";

/**
 * The slice of the whiteboard the item store needs to keep the UI in sync,
 * notify listeners, record undo steps and resolve tools when importing.
 */
export interface ItemStoreHost {
  requestUpdate(): void;
  draw(): void;
  dispatchEvent(event: Event): boolean;
  commitHistory(): void;
  /** `true` during a pointer interaction (drawing/dragging). */
  isInteracting(): boolean;
  /** Resolve a registered tool by its name/type (used when importing). */
  getToolInstance(
    type: string
  ): WhiteboardTool<WhiteboardItem<WhiteboardItemType>> | undefined;
}

/** An item as given to the board: a live item, or its exported JSON. */
export type ItemInput =
  | WhiteboardItem<WhiteboardItemType>
  | ExportedWhiteboardItem<WhiteboardItemType>;

/**
 * Whether a value has the shape of an exported item (`id`, `type`, `data`).
 * Checked on everything that comes from outside (imports, remote peers), so a
 * malformed entry is skipped instead of breaking the board.
 */
export const isExportedItem = (
  value: unknown
): value is ExportedWhiteboardItem<WhiteboardItemType> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { id, type, data } = value as Record<string, unknown>;
  return (
    typeof id === "string" &&
    id.length > 0 &&
    typeof type === "string" &&
    type.length > 0 &&
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data)
  );
};

/** Whether the value is a live item rather than exported JSON. */
const isLiveItem = (
  value: ItemInput | null
): value is WhiteboardItem<WhiteboardItemType> =>
  typeof (value as { export?: unknown } | null)?.export === "function";

/** Said when items are refused for want of room (see `MAX_ITEMS`). */
const FULL = `A board holds at most ${MAX_ITEMS} items ; skipping`;

/**
 * The whiteboard's data model: the list of items (in stacking order) plus the
 * selection and hover state.
 *
 * It owns every create/read/update/delete and stacking-order operation, emits
 * the `items-updated` events and records undo steps, and asks the host to
 * redraw / re-render as needed. The component exposes thin public methods that
 * delegate here, so its API is unchanged.
 */
export class ItemStore {
  private items: WhiteboardItem<WhiteboardItemType>[] = [];
  // The selected items, in the order they were selected.
  private selectedIds: string[] = [];
  private hoveredItemId: string | null = null;

  private readonly host: ItemStoreHost;

  // Note: an explicit field + assignment (rather than a TypeScript "parameter
  // property") so this module stays runnable under `node --test`, which strips
  // types but does not support non-erasable syntax.
  constructor(host: ItemStoreHost) {
    this.host = host;
  }

  // --- Reads -----------------------------------------------------------------

  getItems(): WhiteboardItem<WhiteboardItemType>[] {
    return this.items;
  }

  exportItems(): ExportedWhiteboardItem<WhiteboardItemType>[] {
    return this.items.map((item) => item.export());
  }

  getItemIndexById(itemId: string): number | null {
    const index = this.items.findIndex((item) => item.getId() === itemId);
    return index === -1 ? null : index;
  }

  getItemById(itemId: string): WhiteboardItem<WhiteboardItemType> | null {
    const index = this.getItemIndexById(itemId);
    return index === null ? null : this.items[index];
  }

  // --- Import / export -------------------------------------------------------

  /**
   * Build a live item from its exported JSON, through the tool of its type.
   *
   * @returns The item, or `null` (after logging why) when the entry is
   * malformed or its tool is not registered; `shouldThrow` throws instead.
   */
  private buildItem(
    item: unknown,
    shouldThrow = false
  ): WhiteboardItem<WhiteboardItemType> | null {
    const fail = (message: string) => {
      if (shouldThrow) {
        throw new Error(message);
      }
      console.error(`${message} ; skipping item`);
      return null;
    };
    if (!isExportedItem(item)) {
      return fail("Invalid item: expected an object with an id, a type and data");
    }
    const tool = this.host.getToolInstance(item.type);
    if (!tool) {
      return fail(`Tool not found: ${item.type}`);
    }
    // Optional: a tool that does not extend `WhiteboardTool` may lack it.
    const error = tool.validateData?.(item.data);
    if (error) {
      return fail(`Invalid ${item.type} item "${item.id}": ${error}`);
    }
    return tool.import(item);
  }

  /**
   * Swap the item at `index` for another one, disposing the old one.
   */
  private replaceAt(
    index: number,
    item: WhiteboardItem<WhiteboardItemType>
  ): void {
    const [previous] = this.items.splice(index, 1, item);
    if (previous !== item) {
      previous.onRemove();
    }
  }

  /**
   * Add an exported item, or replace the item that has the same id (so a
   * duplicate message never ends up as two items).
   */
  importItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    shouldThrow = false
  ): WhiteboardItem<WhiteboardItemType> | null {
    const newItem = this.buildItem(item, shouldThrow);
    if (!newItem) {
      return null;
    }
    const index = this.getItemIndexById(newItem.getId());
    if (index === null) {
      // No room for one more: see `MAX_ITEMS`.
      if (this.items.length >= MAX_ITEMS) {
        console.warn(FULL);
        return null;
      }
      this.items.push(newItem);
    } else {
      this.replaceAt(index, newItem);
    }
    this.host.draw();
    return newItem;
  }

  /**
   * Replace every item with the given exported ones. Malformed entries and
   * entries of an unknown type are skipped (or throw, with `shouldThrow`), and
   * later duplicates of an id replace earlier ones. A list of more than
   * `MAX_ITEMS` items is refused as a whole.
   *
   * @returns Whether the items were loaded.
   */
  importItems(
    items: ExportedWhiteboardItem<WhiteboardItemType>[],
    shouldThrow = false
  ): boolean {
    if (!Array.isArray(items)) {
      return false;
    }
    if (items.length > MAX_ITEMS) {
      if (shouldThrow) {
        throw new Error(FULL);
      }
      console.warn(FULL);
      return false;
    }
    // Built aside first, so a throw half-way leaves the board untouched.
    const built: WhiteboardItem<WhiteboardItemType>[] = [];
    for (const item of items) {
      const newItem = this.buildItem(item, shouldThrow);
      if (newItem) {
        built.push(newItem);
      }
    }
    return this.setItems(built);
  }

  /**
   * Replace every item with the given live ones. Later items with the id of
   * an earlier one replace it; a list of more than `MAX_ITEMS` items is
   * refused as a whole.
   *
   * @returns Whether the items were set.
   */
  setItems(items: WhiteboardItem<WhiteboardItemType>[]): boolean {
    const given = Array.isArray(items) ? items.filter(isLiveItem) : null;
    const byId = new Map<string, WhiteboardItem<WhiteboardItemType>>();
    given?.forEach((item) => {
      byId.delete(item.getId());
      byId.set(item.getId(), item);
    });
    if (!given || byId.size > MAX_ITEMS) {
      console.warn(FULL);
      return false;
    }
    const kept = new Set(byId.values());
    new Set([...this.items, ...given]).forEach((item) => {
      if (!kept.has(item)) {
        item.onRemove();
      }
    });
    this.items = [...kept];
    this.pruneSelection();
    this.host.draw();
    this.host.requestUpdate();
    return true;
  }

  /**
   * Replace the item with the same id, or insert it at `index` (on top by
   * default) when there is none, emitting an `update` or `add` event. Used by
   * undo/redo, which must put items back where they were.
   */
  putItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    index?: number,
    sendEvent = true
  ): WhiteboardItem<WhiteboardItemType> | null {
    const newItem = this.buildItem(item);
    if (!newItem) {
      return null;
    }
    const itemId = newItem.getId();
    const existing = this.getItemIndexById(itemId);
    if (existing !== null) {
      this.replaceAt(existing, newItem);
    } else {
      const at = clamp(index ?? this.items.length, 0, this.items.length);
      this.items.splice(at, 0, newItem);
    }
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail:
            existing !== null
              ? { type: "update", itemId, item: newItem.export() }
              : { type: "add", item: newItem.export() },
        })
      );
    }
    return newItem;
  }

  // --- Create / update / delete ----------------------------------------------

  /**
   * Before a local change that is its own undo step: record what was still
   * pending (text being typed, an option set in the panel) as a step of its
   * own, so it is not undone along with this change.
   */
  private commitPending(sendEvent: boolean): void {
    if (sendEvent && !this.host.isInteracting()) {
      this.host.commitHistory();
    }
  }

  /**
   * Put a live item on top, or in place of the item with the same id (so
   * that adding it twice never makes two items of it).
   *
   * @returns Whether it was added: not when it is not a live item, nor when
   * there is no room left for it (see `MAX_ITEMS`).
   */
  addItem(item: WhiteboardItem<WhiteboardItemType>, sendEvent = true): boolean {
    if (!isLiveItem(item)) {
      return false;
    }
    if (this.getItemIndexById(item.getId()) !== null) {
      this.updateItemById(item.getId(), item, sendEvent);
      return true;
    }
    if (this.items.length >= MAX_ITEMS) {
      console.warn(FULL);
      return false;
    }
    this.commitPending(sendEvent);
    this.items.push(item);
    this.host.draw();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: { type: "add", item: item.export() },
        })
      );
    }

    // Local adds outside a pointer interaction (e.g. inserting a picture) are
    // committed right away; adds during an interaction are committed once at
    // the end of that interaction instead. Remote adds (`sendEvent = false`)
    // are not recorded locally.
    if (sendEvent && !this.host.isInteracting()) {
      this.host.commitHistory();
    }
    return true;
  }

  /**
   * Resolve an item given either live or as exported JSON.
   */
  private toLiveItem(
    item: ItemInput
  ): WhiteboardItem<WhiteboardItemType> | null {
    return isLiveItem(item) ? item : this.buildItem(item);
  }

  updateItem(itemId: string, item: ItemInput): void {
    this.updateItemById(itemId, item, false);
  }

  /**
   * Replace an item, given live or as exported JSON (what `update` events
   * carry), disposing the previous one.
   */
  updateItemById(itemId: string, item: ItemInput, sendEvent = false): void {
    const index = this.getItemIndexById(itemId);
    if (index === null) {
      return;
    }
    // Replacing an item by another one would leave two items with that id
    // (or lose this one): an update keeps the item's id.
    const newId = isLiveItem(item) ? item.getId() : item?.id;
    if (newId !== itemId) {
      console.error(
        `Invalid update of item "${itemId}": it carries the id ` +
          `"${String(newId)}" ; skipping it`
      );
      return;
    }
    const newItem = this.toLiveItem(item);
    if (!newItem) {
      return;
    }
    this.replaceAt(index, newItem);
    this.host.draw();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: { type: "update", itemId, item: newItem.export() },
        })
      );
    }
    this.host.requestUpdate();
  }

  partialItemUpdateById(
    itemId: string,
    updates: Partial<WhiteboardItemType>,
    sendEvent = true
  ): void {
    const index = this.getItemIndexById(itemId);
    if (index === null || typeof updates !== "object" || !updates) {
      return;
    }
    // A change applied silently comes from outside (a peer): check what the
    // item would become. The board's own tools are trusted.
    if (!sendEvent) {
      const current = this.items[index];
      const tool = this.host.getToolInstance(current.getType());
      const error = tool?.validateData?.({
        ...current.export().data,
        ...updates,
      });
      if (error) {
        console.error(
          `Invalid update of ${current.getType()} item "${itemId}": ${error} ; skipping it`
        );
        return;
      }
    }
    this.items[index].partialUpdate(updates);
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: { type: "partial-update", itemId, updates },
        })
      );
    }
  }

  /**
   * Remove an item by its ID.
   *
   * @param itemId The ID of the item to remove.
   * @param sendEvent Whether to notify listeners of the removal.
   */
  removeItemById(itemId: string, sendEvent = false): void {
    const index = this.getItemIndexById(itemId);
    if (index === null) {
      return;
    }

    this.commitPending(sendEvent);
    // Remove the item from the list and run its cleanup callback.
    this.items.splice(index, 1).forEach((item) => item.onRemove());
    this.pruneSelection();
    this.host.draw();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: { type: "remove", itemId },
        })
      );

      // A local removal is undoable (remote ones, with `sendEvent = false`, are
      // not recorded locally). Removals during a pointer interaction (e.g.
      // dragging the eraser across several items) are committed once at the end
      // of the interaction, so the whole stroke is a single undo step.
      if (!this.host.isInteracting()) {
        this.host.commitHistory();
      }
    }

    this.host.requestUpdate();
  }

  /**
   * Dispose every item (running their cleanup) and clear the selection.
   */
  reset(): void {
    this.items.forEach((item) => item.onRemove());
    this.items = [];
    this.selectedIds = [];
    this.host.requestUpdate();
  }

  // --- Selection / hover -----------------------------------------------------

  /**
   * Drop the ids of items that are gone from the selection.
   */
  private pruneSelection(): void {
    if (this.selectedIds.some((id) => this.getItemIndexById(id) === null)) {
      this.selectedIds = this.selectedIds.filter(
        (id) => this.getItemIndexById(id) !== null
      );
    }
  }

  /**
   * Select exactly one item, or nothing with `null`.
   */
  setSelectedItemId(itemId: string | null): void {
    this.setSelectedItemIds(itemId === null ? [] : [itemId]);
  }

  /**
   * Select several items at once. Unknown and repeated ids are ignored.
   */
  setSelectedItemIds(itemIds: string[]): void {
    const ids = [...new Set(itemIds)].filter(
      (id) => this.getItemIndexById(id) !== null
    );
    const unchanged =
      ids.length === this.selectedIds.length &&
      ids.every((id, i) => id === this.selectedIds[i]);
    if (unchanged) {
      return;
    }
    this.selectedIds = ids;
    this.host.draw();
    this.host.requestUpdate();
  }

  /**
   * The id of the selected item, when exactly one item is selected.
   */
  getSelectedItemId(): string | null {
    return this.selectedIds.length === 1 ? this.selectedIds[0] : null;
  }

  /**
   * The selected item, when exactly one item is selected.
   */
  getSelectedItem(): WhiteboardItem<WhiteboardItemType> | null {
    const id = this.getSelectedItemId();
    return id ? this.getItemById(id) : null;
  }

  /**
   * The ids of every selected item, in the order they were selected.
   */
  getSelectedItemIds(): string[] {
    return [...this.selectedIds];
  }

  /**
   * Every selected item, in stacking order (bottom first).
   */
  getSelectedItems(): WhiteboardItem<WhiteboardItemType>[] {
    if (this.selectedIds.length === 0) {
      return [];
    }
    const selected = new Set(this.selectedIds);
    return this.items.filter((item) => selected.has(item.getId()));
  }

  isItemSelected(itemId: string): boolean {
    return this.selectedIds.includes(itemId);
  }

  setHoveredItemId(itemId: string | null): void {
    if (itemId !== this.hoveredItemId) {
      this.hoveredItemId = itemId;
      this.host.draw();
      this.host.requestUpdate();
    }
  }

  getHoveredItemId(): string | null {
    return this.hoveredItemId;
  }

  getHoveredItem(): WhiteboardItem<WhiteboardItemType> | null {
    return this.hoveredItemId ? this.getItemById(this.hoveredItemId) : null;
  }

  // --- Stacking order (z-order) ----------------------------------------------
  //
  // Items are drawn in array order: the first is at the back, the last on top.
  // Reordering the array changes which item is drawn over which.

  moveItemToIndex(itemId: string, toIndex: number, sendEvent = true): void {
    const fromIndex = this.getItemIndexById(itemId);
    if (fromIndex === null) {
      return;
    }

    const target = clamp(toIndex, 0, this.items.length - 1);
    if (target === fromIndex) {
      return;
    }

    this.commitPending(sendEvent);
    const [item] = this.items.splice(fromIndex, 1);
    this.items.splice(target, 0, item);
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: {
            type: "reorder",
            itemId,
            toIndex: target,
            // Full resulting order, so remote clients can reproduce it robustly.
            order: this.items.map((current) => current.getId()),
          },
        })
      );
      this.host.commitHistory();
    }
  }

  moveItemForward(itemId: string, sendEvent = true): void {
    const index = this.getItemIndexById(itemId);
    if (index === null) {
      return;
    }
    this.moveItemToIndex(itemId, index + 1, sendEvent);
  }

  moveItemBackward(itemId: string, sendEvent = true): void {
    const index = this.getItemIndexById(itemId);
    if (index === null) {
      return;
    }
    this.moveItemToIndex(itemId, index - 1, sendEvent);
  }

  bringItemToFront(itemId: string, sendEvent = true): void {
    this.moveItemToIndex(itemId, this.items.length - 1, sendEvent);
  }

  sendItemToBack(itemId: string, sendEvent = true): void {
    this.moveItemToIndex(itemId, 0, sendEvent);
  }

  /**
   * Reorder every item to match the given list of IDs. Items whose ID is not in
   * the list keep their relative order and are appended at the end. Used to
   * apply a stacking-order change coming from another client.
   */
  applyItemsOrder(orderIds: string[], sendEvent = false): void {
    if (!Array.isArray(orderIds)) {
      return;
    }
    this.commitPending(sendEvent);
    const byId = new Map(this.items.map((item) => [item.getId(), item]));
    const reordered: WhiteboardItem<WhiteboardItemType>[] = [];

    for (const id of orderIds) {
      const item = byId.get(id);
      if (item) {
        reordered.push(item);
        byId.delete(id);
      }
    }
    // Keep any items that were not referenced in the order.
    for (const item of this.items) {
      if (byId.has(item.getId())) {
        reordered.push(item);
      }
    }

    this.items = reordered;
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.host.dispatchEvent(
        new CustomEvent("items-updated", {
          detail: {
            type: "reorder",
            order: this.items.map((item) => item.getId()),
          },
        })
      );
      this.host.commitHistory();
    }
  }
}
