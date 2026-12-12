import type { WhiteboardItem, WhiteboardItemType } from "./item";

type Item = WhiteboardItem<WhiteboardItemType>;

/**
 * Whether the point is inside the box, widened by `margin` on every side.
 */
export const boxContains = (
  box: { x: number; y: number; width: number; height: number } | null,
  x: number,
  y: number,
  margin: number
): boolean =>
  box !== null &&
  x >= box.x - margin &&
  x <= box.x + box.width + margin &&
  y >= box.y - margin &&
  y <= box.y + box.height + margin;

/**
 * The topmost item whose own shape is at (`x`, `y`), within `tolerance`: a
 * diagonal line or a freehand stroke is only found near the stroke, not
 * anywhere in its (mostly empty) box.
 *
 * @param items The items, in stacking order (bottom first).
 */
export const topmostItemAt = (
  items: Item[],
  x: number,
  y: number,
  tolerance: number
): Item | null => {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    // The box, widened by the tolerance, rules most items out cheaply. The
    // shape itself is tested in the item's own (unrotated) frame.
    if (!boxContains(item.getBounds(), x, y, tolerance)) {
      continue;
    }
    const local = item.toLocal(x, y);
    if (item.isHitAt(local.x, local.y, tolerance)) {
      return item;
    }
  }
  return null;
};
