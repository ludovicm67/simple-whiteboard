/**
 * Where to move items in the stacking order: all the way to the front or the
 * back, or one step forward or backward.
 */
export type Placement = "front" | "back" | "forward" | "backward";

/**
 * The stacking order (bottom first) after moving some items, which keep their
 * order among themselves.
 *
 * One step forward moves each moved item over the next item that is not
 * moved; one step backward under the previous one. Items already against the
 * front (or back) stay there, and the others close up behind them.
 *
 * @param order The ids of every item, bottom first.
 * @param moved The ids of the items to move.
 * @param placement Where to move them.
 * @returns The new order, bottom first.
 */
export const arrangeOrder = (
  order: string[],
  moved: Iterable<string>,
  placement: Placement
): string[] => {
  const selected = new Set(moved);
  const isMoved = (id: string) => selected.has(id);
  switch (placement) {
    case "front":
      return [
        ...order.filter((id) => !isMoved(id)),
        ...order.filter(isMoved),
      ];
    case "back":
      return [
        ...order.filter(isMoved),
        ...order.filter((id) => !isMoved(id)),
      ];
    case "forward": {
      const result = [...order];
      for (let i = result.length - 2; i >= 0; i--) {
        if (isMoved(result[i]) && !isMoved(result[i + 1])) {
          [result[i], result[i + 1]] = [result[i + 1], result[i]];
        }
      }
      return result;
    }
    case "backward": {
      const result = [...order];
      for (let i = 1; i < result.length; i++) {
        if (isMoved(result[i]) && !isMoved(result[i - 1])) {
          [result[i], result[i - 1]] = [result[i - 1], result[i]];
        }
      }
      return result;
    }
  }
};
