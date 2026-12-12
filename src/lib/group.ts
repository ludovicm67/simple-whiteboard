import type { WhiteboardItem, WhiteboardItemType } from "./item";
import { unionBox, type Box } from "./selectionBox";

type Item = WhiteboardItem<WhiteboardItemType>;

/**
 * The box around several items: the selection box of a group.
 */
export const groupBox = (items: Item[]): Box | null =>
  unionBox(items.map((item) => item.getBoundingBox()));

/**
 * Whether a group of items can be resized with its box: every item has to be
 * able to fill a box of its own.
 */
export const isGroupResizable = (items: Item[]): boolean =>
  items.length > 0 &&
  items.every((item) => item.isResizable() && item.canResizeToBox());

/**
 * Whether resizing the group keeps its proportions, which it does as soon as
 * one of its items keeps its own (a circle stays round in the group too).
 */
export const groupKeepsAspectRatio = (items: Item[]): boolean =>
  items.some((item) => item.keepsAspectRatio());
