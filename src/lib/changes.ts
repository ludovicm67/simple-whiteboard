/**
 * Pure helpers behind the per-item undo history: describing what a change did
 * to the board, and putting items back in the right place in the stacking
 * order when it is undone or redone. Kept free of the DOM and of the
 * whiteboard so they can be unit-tested on their own.
 */

/**
 * The board as the history sees it: each item's exported JSON, by id, plus
 * the stacking order (first id at the back).
 */
export interface BoardSnapshot {
  items: Map<string, string>;
  order: string[];
}

/**
 * One item's state before and after a change: its exported JSON, or `null`
 * when it did not exist (so `before: null` is an addition, `after: null` a
 * removal, and both set is an update).
 */
export interface ItemChange {
  id: string;
  before: string | null;
  after: string | null;
}

/**
 * Everything one undo step changed.
 */
export interface Change {
  items: ItemChange[];
  /** Ids whose place in the stacking order changed. */
  moved: string[];
  /**
   * The stacking order before and after the change. Only kept when the change
   * added, removed or moved items (empty otherwise), since it is only needed
   * to put items back in place.
   */
  orderBefore: string[];
  orderAfter: string[];
}

/**
 * Which items moved between two stacking orders.
 *
 * Only ids present in both are considered. The items that did *not* move are
 * the longest run that kept its relative order (a longest increasing
 * subsequence), so moving one item to the front reports that item alone,
 * rather than every item it jumped over.
 *
 * @param before The previous order.
 * @param after The new order.
 * @returns The ids that moved, in their new order.
 */
export const movedIds = (before: string[], after: string[]): string[] => {
  const beforeIndex = new Map(before.map((id, index) => [id, index]));
  const common = after.filter((id) => beforeIndex.has(id));
  const positions = common.map((id) => beforeIndex.get(id) as number);

  // Patience sorting: `tails[k]` is the index (into `positions`) of the
  // smallest tail of an increasing run of length k + 1.
  const tails: number[] = [];
  const previous: number[] = new Array(positions.length).fill(-1);
  for (let i = 0; i < positions.length; i++) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (positions[tails[mid]] < positions[i]) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    if (low > 0) {
      previous[i] = tails[low - 1];
    }
    tails[low] = i;
  }

  const stayed = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i !== -1; ) {
    stayed.add(i);
    i = previous[i];
  }
  return common.filter((_, index) => !stayed.has(index));
};

/**
 * Describe what changed between two snapshots.
 *
 * @param before The board before.
 * @param after The board after.
 * @returns The change, or `null` when nothing changed.
 */
export const diffSnapshots = (
  before: BoardSnapshot,
  after: BoardSnapshot
): Change | null => {
  const items: ItemChange[] = [];
  for (const [id, json] of before.items) {
    const next = after.items.get(id) ?? null;
    if (next !== json) {
      items.push({ id, before: json, after: next });
    }
  }
  for (const [id, json] of after.items) {
    if (!before.items.has(id)) {
      items.push({ id, before: null, after: json });
    }
  }

  const moved = movedIds(before.order, after.order);
  if (items.length === 0 && moved.length === 0) {
    return null;
  }

  const needsOrder =
    moved.length > 0 ||
    items.some((item) => item.before === null || item.after === null);
  return {
    items,
    moved,
    orderBefore: needsOrder ? [...before.order] : [],
    orderAfter: needsOrder ? [...after.order] : [],
  };
};

/**
 * Put some items in `current` right after the item that preceded them in
 * `reference` (the nearest earlier one that is still present). Items with no
 * such predecessor go to the back (the start); items unknown to `reference`
 * go on top (the end). Every other item keeps its place.
 *
 * Used to re-insert a removed item where it was, or to move an item back,
 * without disturbing items other people added or moved in the meantime.
 *
 * @param current The current order.
 * @param ids The ids to place (whether or not they are already in `current`).
 * @param reference The order they should follow.
 * @returns The new order.
 */
export const placeAfterPredecessors = (
  current: string[],
  ids: string[],
  reference: string[]
): string[] => {
  const placing = new Set(ids);
  const result = current.filter((id) => !placing.has(id));
  const referenceIndex = new Map(reference.map((id, index) => [id, index]));

  // In reference order, so an item's predecessor is placed before it is.
  const sorted = [...placing].sort(
    (a, b) =>
      (referenceIndex.get(a) ?? Infinity) - (referenceIndex.get(b) ?? Infinity)
  );
  for (const id of sorted) {
    const index = referenceIndex.get(id);
    let insertAt = result.length;
    if (index !== undefined) {
      insertAt = 0;
      for (let j = index - 1; j >= 0; j--) {
        const at = result.indexOf(reference[j]);
        if (at !== -1) {
          insertAt = at + 1;
          break;
        }
      }
    }
    result.splice(insertAt, 0, id);
  }
  return result;
};

/**
 * The stacking order of the items in `known`, following `current`, with the
 * known items that are missing from it put back where `previous` had them.
 *
 * Keeps the history's idea of the order in step with the board when only some
 * items are taken into account (e.g. absorbing a remote change while a local
 * drag that added or erased items is still uncommitted).
 *
 * @param previous The order the history knew so far.
 * @param current The board's current order.
 * @param known The ids the history knows about.
 * @returns The reconciled order.
 */
export const reconcileOrder = (
  previous: string[],
  current: string[],
  known: { has(id: string): boolean }
): string[] => {
  const present = current.filter((id) => known.has(id));
  const presentIds = new Set(present);
  const missing = previous.filter((id) => known.has(id) && !presentIds.has(id));
  return missing.length ? placeAfterPredecessors(present, missing, previous) : present;
};
