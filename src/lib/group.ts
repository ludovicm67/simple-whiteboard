import type { WhiteboardItem, WhiteboardItemType } from "./item";
import {
  mapPoint,
  moveWithinWorld,
  turnsWithinWorld,
  unionBox,
  type Box,
} from "./selectionBox";

type Item = WhiteboardItem<WhiteboardItemType>;

/**
 * The box around several items: the selection box of a group.
 */
export const groupBox = (items: Item[]): Box | null =>
  unionBox(items.map((item) => item.getBounds()));

/** Each item's own box, before it is turned: where its data lies. */
const ownBoxes = (items: Item[]) => items.map((item) => item.getBoundingBox());

/**
 * A move of the items by (`dx`, `dy`), cut short where their data would go
 * past the world's limits, which peers and imports refuse.
 */
export const moveItemsWithinWorld = (
  items: Item[],
  dx: number,
  dy: number
): [number, number] => moveWithinWorld(unionBox(ownBoxes(items)), dx, dy);

/** Whether the items, turned about `pivot`, stay within the world's limits. */
export const turnItemsWithinWorld = (
  items: Item[],
  pivot: { x: number; y: number }
): boolean => turnsWithinWorld(ownBoxes(items), pivot);

/**
 * Whether resizing the selection can stretch it along an axis. A single
 * item says so itself (a horizontal line has no height to set). Several
 * items stretch like the box around them, as dragging one of its handles
 * does: so do flat items, which move apart, unless they all lie on one line
 * across that axis (two lines end to end).
 */
export const selectionStretchesAlong = (
  items: Item[],
  axis: "x" | "y"
): boolean => {
  if (items.some((item) => item.canStretchAlong(axis))) {
    return true;
  }
  if (items.length < 2) {
    return false;
  }
  const centres = items.flatMap((item) => {
    const box = item.getBounds();
    if (!box) {
      return [];
    }
    return [axis === "x" ? box.x + box.width / 2 : box.y + box.height / 2];
  });
  if (centres.length < 2) {
    return false;
  }
  return Math.max(...centres) - Math.min(...centres) > 0.5;
};

/**
 * Whether a group of items can be resized with its box: every item has to be
 * able to fill a box of its own.
 */
export const isGroupResizable = (items: Item[]): boolean =>
  items.length > 0 &&
  items.every((item) => item.isResizable() && item.canResizeToBox());

/**
 * Whether resizing the group keeps its proportions, which it does as soon as
 * one of its items keeps its own (a circle stays round in the group too), or
 * is turned: stretching a turned box along the board's axes would skew it.
 */
export const groupKeepsAspectRatio = (items: Item[]): boolean =>
  items.some((item) => item.keepsAspectRatio() || item.getRotation() !== 0);

/**
 * Whether the selection gets a handle to turn it: a single item that can
 * turn (but not a line or an arrow, which its end handles already turn), or
 * several items that can all turn.
 */
export const showsRotateHandle = (items: Item[]): boolean => {
  if (items.length === 1) {
    const [item] = items;
    return (
      item.canRotate() &&
      !item.getSelectionPath() &&
      item.getBoundingBox() !== null
    );
  }
  return items.length > 1 && items.every((item) => item.canRotate());
};

/**
 * The box of a turned item when the group it belongs to is scaled from
 * `from` to `to` (keeping its proportions): its centre follows the group, and
 * its size scales by as much, in its own frame.
 */
export const scaleTurnedBox = (itemBox: Box, from: Box, to: Box): Box => {
  const scale =
    from.width > 0
      ? to.width / from.width
      : from.height > 0
        ? to.height / from.height
        : 1;
  const center = mapPoint(
    { x: itemBox.x + itemBox.width / 2, y: itemBox.y + itemBox.height / 2 },
    from,
    to
  );
  const width = itemBox.width * scale;
  const height = itemBox.height * scale;
  return { x: center.x - width / 2, y: center.y - height / 2, width, height };
};
