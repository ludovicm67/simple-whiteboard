/**
 * Pure helpers behind the per-item undo history: describing what a change did
 * to the board, taking back only the fields a change set, and putting items
 * back in the right place in the stacking order when it is undone or redone.
 * Kept free of the DOM and of the whiteboard so they can be unit-tested on
 * their own.
 */

/**
 * The board as the history sees it: each item's state, by id, plus the
 * stacking order (first id at the back).
 */
export interface BoardSnapshot<T = unknown> {
  items: Map<string, T>;
  order: string[];
}

/**
 * One item's state before and after a change, or `null` when it did not
 * exist (so `before: null` is an addition, `after: null` a removal, and both
 * set is an update).
 */
export interface ItemChange<T = unknown> {
  id: string;
  before: T | null;
  after: T | null;
}

/**
 * Everything one undo step changed.
 */
export interface Change<T = unknown> {
  items: ItemChange<T>[];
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

/** An item as exported: what the history keeps of it. */
export interface ItemState {
  id: string;
  type: string;
  data: object;
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null;

/**
 * Whether two values of an item's data are the same. Objects (options, a
 * list of points) are compared by content.
 */
export const sameValue = (a: unknown, b: unknown): boolean =>
  a === b ||
  (isObject(a) && isObject(b) && JSON.stringify(a) === JSON.stringify(b));

/**
 * Whether two states of an item are the same, field by field: a field that
 * did not change (a picture's source) is not compared by content.
 */
export const sameItem = (a: ItemState | null, b: ItemState | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.type === b.type &&
    !revertFields(b.data as Fields, a.data as Fields, b.data as Fields));

/**
 * A copy of an item's state that later changes to the item cannot reach:
 * objects in its data are copied, while strings (a picture's source, often
 * megabytes) are shared rather than duplicated. Fields set to `undefined`
 * are left out.
 */
export const detachItem = <T extends ItemState>(item: T): T => ({
  ...item,
  data: Object.fromEntries(
    Object.entries(item.data).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, copy(value)]]
    )
  ),
});

/** A copy of an object; any other value as it is. */
const copy = (value: unknown): unknown =>
  isObject(value) ? JSON.parse(JSON.stringify(value)) : value;

/**
 * The fields to set on an item to take back a change that set it from
 * `wanted` to `set`: every field the change set goes back to its value in
 * `wanted`, but only where `current` still holds what the change set, so a
 * later change by someone else (to that field, or to any other) is kept.
 *
 * @param current The item's data now.
 * @param wanted The data to go back to.
 * @param set The data the change left.
 * @returns The fields to set, as copies (`undefined` for a field to
 * remove), or `null` when there is none.
 */
export const revertFields = (
  current: Fields,
  wanted: Fields,
  set: Fields
): Fields | null => {
  let patch: Fields | null = null;
  for (const key of Object.keys({ ...wanted, ...set })) {
    const [was, left, now] = [wanted[key], set[key], current[key]];
    if (!sameValue(was, left) && sameValue(now, left)) {
      (patch ??= {})[key] = copy(was);
    }
  }
  return patch;
};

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
 * @param same Whether two states of an item are the same (by default, the
 * same value).
 * @returns The change, or `null` when nothing changed.
 */
export const diffSnapshots = <T>(
  before: BoardSnapshot<T>,
  after: BoardSnapshot<T>,
  same: (a: T, b: T) => boolean = (a, b) => a === b
): Change<T> | null => {
  const items: ItemChange<T>[] = [];
  for (const [id, json] of before.items) {
    const next = after.items.get(id) ?? null;
    if (next === null || !same(json, next)) {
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
