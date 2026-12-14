import {
  detachItem,
  diffSnapshots,
  placeAfterPredecessors,
  reconcileOrder,
  revertFields,
  sameItem,
  type BoardSnapshot,
  type Change,
} from "../lib/changes.ts";
import type { ExportedWhiteboardItem, WhiteboardItemType } from "../lib/item";

/** An item's state, as exported. */
type State = ExportedWhiteboardItem<WhiteboardItemType>;

/**
 * The slice of the whiteboard that the history controller needs to read the
 * board, change items while undoing or redoing, and notify listeners.
 */
export interface HistoryHost {
  /**
   * The id of every item, in stacking order: the same array as long as the
   * order does not change. Not to be modified.
   */
  getOrder(): string[];
  /**
   * An item's state, exported, or `null` when there is no such item: the same
   * object as long as the item does not change, which later changes to the
   * item do not reach (see `detachItem`). Not to be modified.
   */
  getItemState(itemId: string): State | null;
  /**
   * Update the item with the same id, or insert it at `index` when there is
   * none, emitting an `update` or `add` event.
   */
  putItem(item: State, index?: number): boolean;
  /** Change some fields of an item, emitting a `partial-update` event. */
  patchItem(itemId: string, updates: Partial<WhiteboardItemType>): boolean;
  /** Remove an item, emitting a `remove` event when `sendEvent` is set. */
  removeItemById(itemId: string, sendEvent: boolean): void;
  /** Apply a stacking order, emitting a `reorder` event when `sendEvent` is set. */
  applyItemsOrder(orderIds: string[], sendEvent: boolean): void;
  draw(): void;
  requestUpdate(): void;
  dispatchEvent(event: Event): boolean;
  /**
   * Whether an item holds nothing worth keeping (a text without characters).
   * The history never keeps such a state for undo or redo to bring back.
   */
  isBlank?(item: State): boolean;
}

/** How many undo steps are kept. */
const LIMIT = 50;

/**
 * Owns the undo/redo history for a whiteboard.
 *
 * Each step records what *this* user changed, item by item: the state of
 * every item it added, removed or updated, before and after, plus where items
 * sat in the stacking order when that matters. Undoing puts back only the
 * fields this user changed, and only where they still hold what this user
 * set, and leaves every other item alone: changes made meanwhile by other
 * people (applied with `absorb`, never recorded) are never undone or deleted.
 *
 * Items that did not change are not exported again: the host hands the same
 * state back until they change, and steps share it (a picture's source is
 * kept once, however often the picture is moved).
 *
 * Undo and redo change the board through the host's regular methods, so they
 * emit the usual `add` / `update` / `partial-update` / `remove` / `reorder`
 * events, which collaborators apply like any other change.
 */
export class HistoryController {
  private undoStack: Change<State>[] = [];
  private redoStack: Change<State>[] = [];

  /**
   * The board as of the last recorded or absorbed change. The next commit
   * records the difference between it and the board.
   */
  private baseline: BoardSnapshot<State> = { items: new Map(), order: [] };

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
  private snapshot(): BoardSnapshot<State> {
    const order = this.host.getOrder();
    const items = new Map<string, State>();
    for (const id of order) {
      const state = this.host.getItemState(id);
      if (state) {
        items.set(id, state);
      }
    }
    return { items, order };
  }

  /** What changed since the baseline (see `diffSnapshots`). */
  private diff(current = this.snapshot()): Change<State> | null {
    return diffSnapshots(this.baseline, current, sameItem);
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
    const steps = this.undoStack.length;
    const previous = this.baseline;
    const current = this.snapshot();
    const change = this.withoutBlankStates(
      this.diff(current),
      previous.order,
      current.order
    );
    this.baseline = current;
    if (!change) {
      if (
        (wasPending && this.undoStack.length === 0) ||
        this.undoStack.length !== steps
      ) {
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
   * Only those items are read, so a change to one item costs the same on a
   * large board as on a small one.
   *
   * @param itemIds The items the change touched, or `"all"` for every item.
   * The stacking order is always brought up to date.
   */
  absorb(itemIds: Iterable<string> | "all"): void {
    if (this.applying) {
      return;
    }
    const { items } = this.baseline;
    const order = this.host.getOrder();
    const ids =
      itemIds === "all" ? new Set([...items.keys(), ...order]) : itemIds;
    for (const id of ids) {
      const state = this.host.getItemState(id);
      if (state) {
        items.set(id, state);
      } else {
        items.delete(id);
      }
    }
    this.baseline.order = reconcileOrder(this.baseline.order, order, items);
  }

  /**
   * Whether a recorded state of an item is blank (see `HistoryHost.isBlank`).
   */
  private isBlank(state: State | null): boolean {
    return state !== null && !!this.host.isBlank?.(state);
  }

  /**
   * Take the blank states of an item out of the recorded steps, latest first,
   * as long as the item was blank after them (adding a text, emptying it):
   * strips those entries, and drops the steps left empty.
   *
   * @returns The item's state before the earliest step stripped (`null` if
   * that step added it), or `undefined` if none was.
   */
  private stripBlankStates(itemId: string): State | null | undefined {
    let earliest: State | null | undefined;
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      const change = this.undoStack[i];
      const entry = change.items.find((item) => item.id === itemId);
      if (!entry) {
        continue;
      }
      if (!this.isBlank(entry.after)) {
        break;
      }
      earliest = entry.before;
      change.items = change.items.filter((item) => item !== entry);
      change.moved = change.moved.filter((id) => id !== itemId);
      if (change.items.length === 0 && change.moved.length === 0) {
        this.undoStack.splice(i, 1);
      }
    }
    return earliest;
  }

  /**
   * A new step, without the blank states it starts from: an item that was
   * blank before it (a text just added, then typed into) takes its state
   * from before the steps that left it blank, so adding it and filling it in
   * are one step. `null` when nothing is left.
   */
  private withoutBlankStates(
    change: Change<State> | null,
    orderBefore: string[],
    orderAfter: string[]
  ): Change<State> | null {
    if (!change || !this.host.isBlank) {
      return change;
    }
    for (const entry of change.items) {
      if (this.isBlank(entry.before)) {
        const earliest = this.stripBlankStates(entry.id);
        if (earliest !== undefined) {
          entry.before = earliest;
        }
      }
    }
    change.items = change.items.filter(
      (item) => !sameItem(item.before, item.after)
    );
    if (change.items.length === 0 && change.moved.length === 0) {
      return null;
    }
    // Now adding an item: undo and redo need to know where it goes.
    if (
      change.orderAfter.length === 0 &&
      change.items.some((item) => item.before === null || item.after === null)
    ) {
      change.orderBefore = [...orderBefore];
      change.orderAfter = [...orderAfter];
    }
    return change;
  }

  /**
   * Remove an item that turned out unwanted (a text left empty), and keep
   * the history from ever bringing it back blank: the steps that only left
   * it blank (adding it, emptying it) go, and its removal is recorded as a
   * step of its own only if it held something before. Nothing else is
   * recorded: a change in progress (a drag) stays pending until it ends.
   *
   * @param itemId The item to remove.
   * @param remove Removes it from the board (emitting a `remove` event).
   */
  discard(itemId: string, remove: () => void): void {
    if (this.applying) {
      remove();
      return;
    }
    const orderBefore = this.host.getOrder();
    remove();
    const recorded = this.baseline.items.get(itemId) ?? null;
    const earliest = this.isBlank(recorded)
      ? this.stripBlankStates(itemId)
      : undefined;
    const last = earliest === undefined ? recorded : earliest;
    this.baseline.items.delete(itemId);
    this.baseline.order = this.baseline.order.filter((id) => id !== itemId);
    if (last !== null && !this.isBlank(last)) {
      this.undoStack.push({
        items: [{ id: itemId, before: last, after: null }],
        moved: [],
        orderBefore,
        orderAfter: orderBefore.filter((id) => id !== itemId),
      });
      if (this.undoStack.length > LIMIT) {
        this.undoStack.splice(0, this.undoStack.length - LIMIT);
      }
    }
    this.redoStack = [];
    // Only what is still in progress elsewhere is left to record.
    this.pending = this.diff() !== null;
    this.host.requestUpdate();
    this.dispatchChanged();
  }

  /**
   * Take back the local changes not recorded yet (a gesture that turned out
   * to be a pinch), telling peers as undo does, and record nothing.
   */
  revertPending(): void {
    if (this.applying) {
      return;
    }
    const change = this.diff();
    if (change) {
      this.apply(change, "undo");
      this.host.draw();
    }
    this.pending = this.diff() !== null;
    this.host.requestUpdate();
    this.dispatchChanged();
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
  private step(
    from: Change<State>[],
    to: Change<State>[],
    direction: "undo" | "redo"
  ): void {
    while (from.length > 0) {
      const change = from.pop() as Change<State>;
      if (this.apply(change, direction)) {
        // A text taken back while still blank: nothing for redo to add.
        if (direction === "undo" && this.host.isBlank) {
          change.items = change.items.filter(
            (item) => item.before !== null || !this.isBlank(item.after)
          );
        }
        if (change.items.length > 0 || change.moved.length > 0) {
          to.push(change);
        }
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
   * - An item the step updated gets back the fields the step changed, those
   *   that still hold what it set; it is skipped if someone has deleted it
   *   since.
   * - An item the step added or removed is put back wholly: updated if it is
   *   there, re-inserted where it was otherwise.
   * - Items the step moved are put back after their former neighbour.
   *
   * @returns Whether anything was changed.
   */
  private apply(change: Change<State>, direction: "undo" | "redo"): boolean {
    const undo = direction === "undo";
    const reference = undo ? change.orderBefore : change.orderAfter;
    const touched: string[] = [];

    this.applying = true;
    try {
      const inserts = new Map<string, State>();

      for (const item of change.items) {
        const target = undo ? item.before : item.after;
        const source = undo ? item.after : item.before;
        const current = this.host.getItemState(item.id);
        if (target === null) {
          if (current) {
            this.host.removeItemById(item.id, true);
            touched.push(item.id);
          }
        } else if (current) {
          // Only what was put back counts: an item the board now refuses
          // (data that no longer validates) leaves the step as it was.
          if (this.restore(current, target, source)) {
            touched.push(item.id);
          }
        } else if (item.before === null || item.after === null) {
          inserts.set(item.id, target);
        }
      }

      if (inserts.size > 0) {
        const current = this.host.getOrder();
        const order = placeAfterPredecessors(current, [...inserts.keys()], reference);
        // In final order, so every item before an insertion is already there.
        order.forEach((id, index) => {
          const item = inserts.get(id);
          if (item && this.host.putItem(detachItem(item), index)) {
            touched.push(id);
          }
        });
      }

      const current = this.host.getOrder();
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

  /**
   * Put an item back in the `target` state. When the step changed it from
   * `source`, only the fields it changed go back, and only those that still
   * hold what it set: someone else's later change (a word typed while this
   * user's move is undone) stays. Otherwise it is put back wholly.
   *
   * @returns Whether anything was put back.
   */
  private restore(current: State, target: State, source: State | null): boolean {
    if (source === null || current.type !== target.type || source.type !== target.type) {
      return this.host.putItem(detachItem(target));
    }
    const patch = revertFields(
      current.data as Record<string, unknown>,
      target.data as Record<string, unknown>,
      source.data as Record<string, unknown>
    );
    if (!patch) {
      return false;
    }
    // A field to take away (a rotation back to none): only a whole update
    // can.
    return Object.values(patch).includes(undefined)
      ? this.host.putItem(detachItem({ ...target, data: { ...current.data, ...patch } }))
      : this.host.patchItem(target.id, patch);
  }

  private dispatchChanged(): void {
    this.host.dispatchEvent(
      new CustomEvent("history-changed", {
        detail: { canUndo: this.canUndo(), canRedo: this.canRedo() },
      })
    );
  }
}
