import { clamp } from "../lib/geometry.ts";
import { MAX_ITEMS } from "../lib/validate.ts";
import { detachItem } from "../lib/changes.ts";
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

/** Some fields of one item to change: what a `partial-update` event carries. */
export interface ItemUpdate {
  itemId: string;
  updates: Partial<WhiteboardItemType>;
}

/**
 * The whiteboard's data model: the list of items (in stacking order) plus the
 * selection and hover state.
 *
 * It owns every create/read/update/delete and stacking-order operation, emits
 * the `items-updated` events and records undo steps, and asks the host to
 * redraw / re-render as needed. The component exposes thin public methods that
 * delegate here, so its API is unchanged.
 *
 * Items are found by id through a map, so reading, changing or removing one
 * does not depend on how many items there are. Items are expected to change
 * through the store only: it keeps each item's exported state for the history
 * until the store itself changes that item.
 */
export class ItemStore {
  private items: WhiteboardItem<WhiteboardItemType>[] = [];
  private byId = new Map<string, WhiteboardItem<WhiteboardItemType>>();
  // The ids in stacking order and each one's index: built when first needed
  // after the list changed (`null` until then), and never modified.
  private order: { ids: string[]; index: Map<string, number> } | null = null;
  // Each item's exported state, kept until the store changes the item.
  private states = new WeakMap<
    WhiteboardItem<WhiteboardItemType>,
    ExportedWhiteboardItem<WhiteboardItemType>
  >();
  // Items added blank (a text not typed into yet): peers hear of them once
  // they hold something, so one left blank never reaches them.
  private unsent = new Set<string>();
  // The selected items, in the order they were selected.
  private selected = new Set<string>();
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
    // Not the items peers have not heard of (see `unsent`): a board that
    // catches up with this list would keep them even once discarded.
    return this.items
      .filter((item) => !this.unsent.has(item.getId()))
      .map((item) => item.export());
  }

  /** The ids in stacking order, and each one's index (see `order`). */
  private indexed(): { ids: string[]; index: Map<string, number> } {
    if (!this.order) {
      const ids = this.items.map((item) => item.getId());
      this.order = { ids, index: new Map(ids.map((id, i) => [id, i])) };
    }
    return this.order;
  }

  /**
   * The id of every item, in stacking order: the same array until the order
   * changes. Not to be modified.
   */
  getOrder(): string[] {
    return this.indexed().ids;
  }

  getItemIndexById(itemId: string): number | null {
    return this.indexed().index.get(itemId) ?? null;
  }

  getItemById(itemId: string): WhiteboardItem<WhiteboardItemType> | null {
    return this.byId.get(itemId) ?? null;
  }

  /**
   * An item's exported state, as the history keeps it: the same object until
   * the store changes the item, and out of reach of later changes to it.
   */
  getItemState(itemId: string): ExportedWhiteboardItem<WhiteboardItemType> | null {
    const item = this.byId.get(itemId);
    if (!item) {
      return null;
    }
    let state = this.states.get(item);
    if (!state) {
      state = detachItem(item.export());
      this.states.set(item, state);
    }
    return state;
  }

  /** The list of items changed: the order is built again when needed. */
  private listChanged(): void {
    this.order = null;
  }

  /**
   * Whether an exported item holds nothing worth keeping, such as a text
   * without characters (see `WhiteboardTool.isBlankData()`).
   */
  isBlank(item: ExportedWhiteboardItem<WhiteboardItemType>): boolean {
    return !!this.host.getToolInstance(item.type)?.isBlankData?.(item.data);
  }

  /**
   * Whether an event about an item must not go out as it is, because peers
   * have not heard of the item: it was added blank. Once it holds something,
   * this sends its `add` instead.
   */
  private holdBack(itemId: string): boolean {
    const item = this.byId.get(itemId);
    if (!item || !this.unsent.has(itemId)) {
      return false;
    }
    const exported = item.export();
    if (!this.isBlank(exported)) {
      this.unsent.delete(itemId);
      this.emit({ type: "add", item: exported });
    }
    return true;
  }

  private emit(detail: Record<string, unknown>): void {
    this.host.dispatchEvent(new CustomEvent("items-updated", { detail }));
  }

  // --- Import / export -------------------------------------------------------

  /**
   * Build a live item from its exported JSON, through the tool of its type.
   *
   * Given the live item that has the entry's id, of the same type, the entry
   * is put into it rather than into a new one, so an editor open on it stays
   * open and a picture keeps its loaded image.
   *
   * @returns The item, or `null` (after logging why) when the entry is
   * malformed or its tool is not registered; `shouldThrow` throws instead.
   */
  private buildItem(
    item: unknown,
    shouldThrow = false,
    live?: WhiteboardItem<WhiteboardItemType> | null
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
    if (live?.getType() === item.type && typeof live.update === "function") {
      live.update(item.data);
      this.states.delete(live);
      return live;
    }
    return tool.import(item);
  }

  /**
   * Swap the item at `index` for another one with the same id, disposing the
   * old one.
   */
  private replaceAt(
    index: number,
    item: WhiteboardItem<WhiteboardItemType>
  ): void {
    const [previous] = this.items.splice(index, 1, item);
    if (previous !== item) {
      this.byId.set(item.getId(), item);
      previous.onRemove();
    }
  }

  /** Put a new item at `index` (on top by default). */
  private insert(item: WhiteboardItem<WhiteboardItemType>, index?: number): void {
    const at = clamp(index ?? this.items.length, 0, this.items.length);
    this.items.splice(at, 0, item);
    this.byId.set(item.getId(), item);
    this.listChanged();
  }

  /**
   * Add an exported item, or update the item that has the same id (so a
   * duplicate message never ends up as two items).
   */
  importItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    shouldThrow = false
  ): WhiteboardItem<WhiteboardItemType> | null {
    return this.place(item, undefined, shouldThrow);
  }

  /**
   * Update the item with the same id as an exported one (in place, when it
   * is of the same type), or insert it at `index` (on top by default).
   *
   * @returns The item, or `null` when the entry is refused.
   */
  private place(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    index?: number,
    shouldThrow = false
  ): WhiteboardItem<WhiteboardItemType> | null {
    const live = this.byId.get(item?.id);
    const newItem = this.buildItem(item, shouldThrow, live);
    if (!newItem) {
      return null;
    }
    if (!live) {
      // No room for one more: see `MAX_ITEMS`.
      if (this.items.length >= MAX_ITEMS) {
        console.warn(FULL);
        return null;
      }
      this.insert(newItem, index);
    } else if (newItem !== live) {
      this.replaceAt(this.items.indexOf(live), newItem);
    }
    this.host.draw();
    return newItem;
  }

  /**
   * Replace every item with the given exported ones. Malformed entries and
   * entries of an unknown type are skipped (or throw, with `shouldThrow`), and
   * of several items with one id, the last one is kept. A list of more than
   * `MAX_ITEMS` items is refused as a whole.
   *
   * @returns Whether the items were loaded.
   */
  importItems(
    items: ExportedWhiteboardItem<WhiteboardItemType>[],
    shouldThrow = false
  ): boolean {
    if (!Array.isArray(items) || items.length > MAX_ITEMS) {
      if (shouldThrow) {
        throw new Error(FULL);
      }
      console.warn(FULL);
      return false;
    }
    // Built aside first, so a throw half-way leaves the board untouched.
    return this.setItems(
      items
        .map((item) => this.buildItem(item, shouldThrow))
        .filter((item) => item !== null)
    );
  }

  /**
   * Replace every item with the given live ones. Of several items with one
   * id, the last one is kept (where the first one was); a list of more than `MAX_ITEMS` items is
   * refused as a whole.
   *
   * @returns Whether the items were set.
   */
  setItems(items: WhiteboardItem<WhiteboardItemType>[]): boolean {
    const given = Array.isArray(items) ? items.filter(isLiveItem) : [];
    // In the place of the first one, the last one.
    const byId = new Map(given.map((item) => [item.getId(), item]));
    if (!Array.isArray(items) || byId.size > MAX_ITEMS) {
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
    this.byId = byId;
    this.listChanged();
    for (const ids of [this.selected, this.unsent]) {
      ids.forEach((id) => this.byId.has(id) || ids.delete(id));
    }
    this.host.draw();
    this.host.requestUpdate();
    return true;
  }

  /**
   * Update the item with the same id (in place, when it is of the same
   * type), or insert it at `index` (on top by default) when there is none,
   * emitting an `update` or `add` event. Used by undo/redo, which must put
   * items back where they were.
   */
  putItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    index?: number,
    sendEvent = true
  ): WhiteboardItem<WhiteboardItemType> | null {
    const existed = this.byId.has(item?.id);
    const newItem = this.place(item, index);
    if (!newItem) {
      return null;
    }
    const itemId = newItem.getId();
    this.host.requestUpdate();

    if (sendEvent && !this.holdBack(itemId)) {
      this.emit(
        existed
          ? { type: "update", itemId, item: newItem.export() }
          : { type: "add", item: newItem.export() }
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
    this.insert(item);
    this.host.draw();

    if (sendEvent) {
      const exported = item.export();
      // A blank item (a text not typed into yet) is announced once it holds
      // something: discarded blank, it never reaches peers.
      if (this.isBlank(exported)) {
        this.unsent.add(item.getId());
      } else {
        this.emit({ type: "add", item: exported });
      }
    }

    // Local adds outside a pointer interaction (e.g. inserting a picture) are
    // committed right away; adds during an interaction are committed once at
    // the end of that interaction instead. Remote adds (`sendEvent = false`)
    // are not recorded locally.
    this.commitPending(sendEvent);
    return true;
  }

  updateItem(itemId: string, item: ItemInput): void {
    this.updateItemById(itemId, item, false);
  }

  /**
   * Replace an item, given live or as exported JSON (what `update` events
   * carry). Exported JSON for an item of the same type updates it in place;
   * a live item replaces it, disposing the previous one.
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
    const newItem = isLiveItem(item)
      ? item
      : this.buildItem(item, false, this.items[index]);
    if (!newItem) {
      return;
    }
    this.replaceAt(index, newItem);
    this.host.draw();

    if (sendEvent && !this.holdBack(itemId)) {
      this.emit({ type: "update", itemId, item: newItem.export() });
    }
    this.host.requestUpdate();
  }

  partialItemUpdateById(
    itemId: string,
    updates: Partial<WhiteboardItemType>,
    sendEvent = true
  ): boolean {
    return this.partialUpdateItems([{ itemId, updates }], sendEvent).length > 0;
  }

  /**
   * Change some fields of several items at once (a group dragged together)
   * in one pass, with one redraw and re-render, and a `partial-update` event
   * for each item.
   *
   * @param changes The items to change, and the fields to set on each.
   * @param sendEvent Whether to notify listeners.
   * @param check Whether to check each item as it would become, skipping it
   * if its tool refuses it: by default for a change applied silently, which
   * comes from outside (a peer). The board's own tools are trusted; undo and
   * redo check, as the item may have changed since (a peer's edit).
   * @returns The changes applied.
   */
  partialUpdateItems(
    changes: ItemUpdate[],
    sendEvent = true,
    check = !sendEvent
  ): ItemUpdate[] {
    const done = changes.filter(({ itemId, updates }) => {
      const item = this.byId.get(itemId);
      if (!item || typeof updates !== "object" || !updates) {
        return false;
      }
      if (check) {
        const error = this.host
          .getToolInstance(item.getType())
          ?.validateData?.({ ...item.export().data, ...updates });
        if (error) {
          console.error(
            `Invalid update of ${item.getType()} item "${itemId}": ${error} ; skipping it`
          );
          return false;
        }
      }
      item.partialUpdate(updates);
      this.states.delete(item);
      return true;
    });
    if (done.length === 0) {
      return done;
    }
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      done.forEach(
        (change) =>
          this.holdBack(change.itemId) ||
          this.emit({ type: "partial-update", ...change })
      );
    }
    return done;
  }

  /**
   * Remove an item by its ID.
   *
   * @param itemId The ID of the item to remove.
   * @param sendEvent Whether to notify listeners of the removal.
   */
  removeItemById(itemId: string, sendEvent = false): void {
    const item = this.byId.get(itemId);
    if (!item) {
      return;
    }

    this.commitPending(sendEvent);
    // Remove the item from the list and run its cleanup callback.
    this.items.splice(this.items.indexOf(item), 1);
    this.byId.delete(itemId);
    this.selected.delete(itemId);
    this.listChanged();
    item.onRemove();
    this.host.draw();

    // An item peers never heard of (added blank) goes without a word.
    if (sendEvent && !this.unsent.delete(itemId)) {
      this.emit({ type: "remove", itemId });
    }
    // A local removal is undoable (remote ones, with `sendEvent = false`, are
    // not recorded locally). Removals during a pointer interaction (e.g.
    // dragging the eraser across several items) are committed once at the end
    // of the interaction, so the whole stroke is a single undo step.
    this.commitPending(sendEvent);

    this.host.requestUpdate();
  }

  /**
   * Dispose every item (running their cleanup) and clear the selection.
   */
  reset(): void {
    this.items.forEach((item) => item.onRemove());
    this.items = [];
    this.byId.clear();
    this.selected.clear();
    this.unsent.clear();
    this.listChanged();
    this.host.requestUpdate();
  }

  // --- Selection / hover -----------------------------------------------------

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
    const ids = new Set(itemIds.filter((id) => this.byId.has(id)));
    const previous = [...this.selected];
    const unchanged =
      ids.size === previous.length &&
      [...ids].every((id, i) => id === previous[i]);
    if (unchanged) {
      return;
    }
    this.selected = ids;
    this.host.draw();
    this.host.requestUpdate();
  }

  /**
   * The id of the selected item, when exactly one item is selected.
   */
  getSelectedItemId(): string | null {
    const [id] = this.selected;
    return this.selected.size === 1 ? id : null;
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
    return [...this.selected];
  }

  /**
   * Every selected item, in stacking order (bottom first).
   */
  getSelectedItems(): WhiteboardItem<WhiteboardItemType>[] {
    return this.items.filter((item) => this.selected.has(item.getId()));
  }

  isItemSelected(itemId: string): boolean {
    return this.selected.has(itemId);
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
    this.listChanged();
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.emit({
        type: "reorder",
        itemId,
        toIndex: target,
        // Full resulting order, so remote clients can reproduce it robustly.
        order: this.getOrder(),
      });
    }
    // Inside a batch or a gesture, part of its undo step.
    this.commitPending(sendEvent);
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
    const placed = new Set<WhiteboardItem<WhiteboardItemType>>();
    for (const id of orderIds) {
      const item = this.byId.get(id);
      if (item) {
        placed.add(item);
      }
    }
    // Keep any items that were not referenced in the order.
    this.items = [...placed, ...this.items.filter((item) => !placed.has(item))];
    this.listChanged();
    this.host.draw();
    this.host.requestUpdate();

    if (sendEvent) {
      this.emit({ type: "reorder", order: this.getOrder() });
    }
    // Inside a batch or a gesture, part of its undo step.
    this.commitPending(sendEvent);
  }
}
