import {
  diffSnapshots,
  placeAfterPredecessors,
  reconcileOrder,
  type BoardSnapshot,
  type Change,
} from "../lib/changes.ts";
import type { ExportedWhiteboardItem, WhiteboardItemType } from "../lib/item";

/**
 * The slice of the whiteboard that the history controller needs to read the
 * board, change items while undoing or redoing, and notify listeners.
 */
export interface HistoryHost {
  /** Serialize every item to plain JSON, in stacking order. */
  exportItems(): ExportedWhiteboardItem<WhiteboardItemType>[];
  /**
   * Replace the item with the same id, or insert it at `index` when there is
   * none, emitting an `update` or `add` event.
   */
  putItem(
    item: ExportedWhiteboardItem<WhiteboardItemType>,
    index?: number
  ): boolean;
  /** Remove an item, emitting a `remove` event when `sendEvent` is set. */
  removeItemById(itemId: string, sendEvent: boolean): void;
  /** Apply a stacking order, emitting a `reorder` event when `sendEvent` is set. */
  applyItemsOrder(orderIds: string[], sendEvent: boolean): void;
  draw(): void;
  requestUpdate(): void;
  dispatchEvent(event: Event): boolean;
}

/** How many undo steps are kept. */
const LIMIT = 50;

/**
 * Owns the undo/redo history for a whiteboard.
 *
 * Each step records what *this* user changed, item by item: the exported JSON
 * of every item it added, removed or updated, before and after, plus where
 * items sat in the stacking order when that matters. Undoing puts those items
 * back and leaves every other item alone, so changes made meanwhile by other
 * people (applied with `absorb`, never recorded) are never undone or deleted.
 *
 * Undo and redo change the board through the host's regular methods, so they
 * emit the usual `add` / `update` / `remove` / `reorder` events, which
 * collaborators apply like any other change.
 */
export class HistoryController {
  private undoStack: Change[] = [];
  private redoStack: Change[] = [];

  /**
   * The board as of the last recorded or absorbed change. The next commit
   * records the difference between it and the board.
   */
  private baseline: BoardSnapshot = { items: new Map(), order: [] };

  // `true` while undoing or redoing, so the changes this makes are not
  // themselves recorded as new steps.
  private applying = false;

  // `true` once the board changed locally since the last commit: such a
  // change (typing, an option set in the panel) is only recorded at the next
  // commit, but can already be undone.
  private pending = false;

  private readonly host: HistoryHost;

  // Note: an explicit field + assignment (rather than a TypeScript "parameter
  // property") so this module stays runnable under `node --test`, which strips
  // types but does not support non-erasable syntax.
  constructor(host: HistoryHost) {
    this.host = host;
  }

  /**
   * Whether an undo or redo is currently being applied.
   */
  get isApplying(): boolean {
    return this.applying;
  }

  /**
   * The current board, as the history compares it.
   */
  private snapshot(): BoardSnapshot {
    const items = new Map<string, string>();
    const order: string[] = [];
    for (const item of this.host.exportItems()) {
      items.set(item.id, JSON.stringify(item));
      order.push(item.id);
    }
    return { items, order };
  }

  /**
   * Forget every step and take the current board as the starting point;
   * nothing before it can be undone.
   */
  reset(): void {
    // Only the undo and redo buttons depend on the stacks: re-render only if
    // they were enabled (not on start-up, where it would be a wasted update).
    const hadSteps = this.canUndo() || this.canRedo();
    this.baseline = this.snapshot();
    this.pending = false;
    this.undoStack = [];
    this.redoStack = [];
    if (hadSteps) {
      this.host.requestUpdate();
    }
    this.dispatchChanged();
  }

  /**
   * Record what changed since the last step as a new undo step. Does nothing
   * if nothing changed, or while an undo or redo is being applied.
   */
  commit(): void {
    if (this.applying) {
      return;
    }
    const wasPending = this.pending;
    this.pending = false;
    const current = this.snapshot();
    const change = diffSnapshots(this.baseline, current);
    this.baseline = current;
    if (!change) {
      if (wasPending && this.undoStack.length === 0) {
        // The change turned out to be no change: nothing to undo after all.
        this.host.requestUpdate();
        this.dispatchChanged();
      }
      return;
    }

    this.undoStack.push(change);
    if (this.undoStack.length > LIMIT) {
      this.undoStack.splice(0, this.undoStack.length - LIMIT);
    }
    this.redoStack = [];
    this.host.requestUpdate();
    this.dispatchChanged();
  }

  /**
   * Take a change that did not come from this user (a remote peer, an import)
   * into account without recording it, so it is neither part of the next undo
   * step nor undone later.
   *
   * Only the given items are taken in: a local change still in progress (e.g.
   * a drag) on other items stays pending, and is recorded by the next commit.
   *
   * @param itemIds The items the change touched, or `"all"` for every item.
   * The stacking order is always brought up to date.
   */
  absorb(itemIds: Iterable<string> | "all"): void {
    if (this.applying) {
      return;
    }
    const current = this.snapshot();
    const ids =
      itemIds === "all"
        ? new Set([...this.baseline.items.keys(), ...current.items.keys()])
        : itemIds;
    for (const id of ids) {
      const json = current.items.get(id);
      if (json === undefined) {
        this.baseline.items.delete(id);
      } else {
        this.baseline.items.set(id, json);
      }
    }
    this.baseline.order = reconcileOrder(
      this.baseline.order,
      current.order,
      this.baseline.items
    );
  }

  /**
   * Take an item that was removed because it turned out unwanted (a text
   * left empty) out of the history: when the last steps are adding it and
   * removing it again, and nothing else, both go, so undo does not bring
   * the item back. Otherwise its removal stays a step of its own.
   *
   * @param itemId The item, already removed from the board.
   */
  forgetItem(itemId: string): void {
    if (this.applying) {
      return;
    }
    // The removal, as a step (removing an item may have recorded it already).
    this.commit();
    const only = (
      change: Change | undefined,
      matches: (item: Change["items"][number]) => boolean
    ) =>
      change !== undefined &&
      change.items.length === 1 &&
      change.items[0].id === itemId &&
      matches(change.items[0]);
    const count = this.undoStack.length;
    if (
      only(this.undoStack[count - 1], (item) => item.after === null) &&
      only(this.undoStack[count - 2], (item) => item.before === null)
    ) {
      this.undoStack.splice(count - 2, 2);
      this.host.requestUpdate();
      this.dispatchChanged();
    }
  }

  /**
   * Whether there is a change that can be undone.
   */
  canUndo(): boolean {
    return this.undoStack.length > 0 || this.pending;
  }

  /**
   * The board changed locally (it emitted an `items-updated` event): the
   * change is recorded at the next commit, and can be undone from now on.
   */
  noteChange(): void {
    if (this.applying || this.pending) {
      return;
    }
    const couldUndo = this.canUndo();
    this.pending = true;
    if (!couldUndo) {
      this.host.requestUpdate();
      this.dispatchChanged();
    }
  }

  /**
   * Whether there is a change that can be redone.
   */
  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /**
   * Undo the last change.
   */
  undo(): void {
    // Flush any pending change first, so it can be redone afterwards.
    this.commit();
    this.step(this.undoStack, this.redoStack, "undo");
  }

  /**
   * Redo the last undone change.
   */
  redo(): void {
    this.commit();
    this.step(this.redoStack, this.undoStack, "redo");
  }

  /**
   * Apply the most recent step of `from` and move it to `to`. A step that no
   * longer changes anything (everything it touched was since removed by
   * someone else) is dropped, and the one before it is applied instead.
   */
  private step(from: Change[], to: Change[], direction: "undo" | "redo"): void {
    while (from.length > 0) {
      const change = from.pop() as Change;
      if (this.apply(change, direction)) {
        to.push(change);
        break;
      }
    }
    this.host.draw();
    this.host.requestUpdate();
    this.dispatchChanged();
  }

  /**
   * Put the items of a step back in their state before (undo) or after (redo)
   * it.
   *
   * - An item to remove is removed if it is still there.
   * - An item to restore is replaced if it is there, re-inserted where it was
   *   if it had been added or removed by the step, and skipped if the step
   *   only updated it and someone has deleted it since.
   * - Items the step moved are put back after their former neighbour.
   *
   * @returns Whether anything was changed.
   */
  private apply(change: Change, direction: "undo" | "redo"): boolean {
    const undo = direction === "undo";
    const reference = undo ? change.orderBefore : change.orderAfter;
    const touched: string[] = [];

    this.applying = true;
    try {
      const present = new Set(this.host.exportItems().map((item) => item.id));
      const inserts = new Map<string, ExportedWhiteboardItem<WhiteboardItemType>>();

      for (const item of change.items) {
        const target = undo ? item.before : item.after;
        if (target === null) {
          if (present.has(item.id)) {
            this.host.removeItemById(item.id, true);
            touched.push(item.id);
          }
        } else if (present.has(item.id)) {
          // Only what was put back counts: an item the board now refuses
          // (data that no longer validates) leaves the step as it was.
          if (this.host.putItem(JSON.parse(target))) {
            touched.push(item.id);
          }
        } else if (item.before === null || item.after === null) {
          inserts.set(item.id, JSON.parse(target));
        }
      }

      if (inserts.size > 0) {
        const current = this.host.exportItems().map((item) => item.id);
        const order = placeAfterPredecessors(current, [...inserts.keys()], reference);
        // In final order, so every item before an insertion is already there.
        order.forEach((id, index) => {
          const item = inserts.get(id);
          if (item && this.host.putItem(item, index)) {
            touched.push(id);
          }
        });
      }

      const current = this.host.exportItems().map((item) => item.id);
      const stillThere = new Set(current);
      const moved = change.moved.filter((id) => stillThere.has(id));
      let reordered = false;
      if (moved.length > 0) {
        const order = placeAfterPredecessors(current, moved, reference);
        if (order.some((id, index) => id !== current[index])) {
          this.host.applyItemsOrder(order, true);
          touched.push(...moved);
          reordered = true;
        }
      }
      // An `add` event carries no position: peers put the item on top. When
      // an item came back below others, the order follows, so they match.
      const onTop = current.slice(current.length - inserts.size);
      if (!reordered && !onTop.every((id) => inserts.has(id))) {
        this.host.applyItemsOrder(current, true);
      }
    } finally {
      // Always cleared: left set, every later commit would be ignored and the
      // history would silently stop recording.
      this.applying = false;
    }

    // What was just applied is now the known state of those items.
    this.absorb(touched);
    return touched.length > 0;
  }

  private dispatchChanged(): void {
    this.host.dispatchEvent(
      new CustomEvent("history-changed", {
        detail: { canUndo: this.canUndo(), canRedo: this.canRedo() },
      })
    );
  }
}
