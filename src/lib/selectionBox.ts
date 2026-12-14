/**
 * The geometry of the selection box: where its eight resize handles sit, which
 * one is under the pointer, and the box a drag on one of them produces.
 *
 * Pure functions, so they can be unit-tested without a canvas.
 */

import { MAX_COORDINATE } from "./validate.ts";

/** A rectangle in world coordinates. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The handles of the selection box, named after the compass points. */
export type BoxHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** Prefix of the box handles' names, set apart from items' own handles. */
export const BOX_HANDLE_PREFIX = "box-";

const CORNERS: BoxHandle[] = ["nw", "ne", "se", "sw"];
const EDGES: BoxHandle[] = ["n", "e", "s", "w"];

/** Grow a box by `margin` on every side. */
export const padBox = (box: Box, margin: number): Box => ({
  x: box.x - margin,
  y: box.y - margin,
  width: box.width + margin * 2,
  height: box.height + margin * 2,
});

/** Where a handle sits on the box. */
export const handlePosition = (
  box: Box,
  handle: BoxHandle
): { x: number; y: number } => {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const middleX = box.x + box.width / 2;
  const middleY = box.y + box.height / 2;
  return {
    x: handle.includes("w") ? left : handle.includes("e") ? right : middleX,
    y: handle.includes("n") ? top : handle.includes("s") ? bottom : middleY,
  };
};

/** Every handle of the box, corners first. */
export const boxHandles = (
  box: Box
): { handle: BoxHandle; x: number; y: number }[] =>
  [...CORNERS, ...EDGES].map((handle) => ({
    handle,
    ...handlePosition(box, handle),
  }));

/** Whether a handle is a corner (resizes along both axes). */
export const isCorner = (handle: BoxHandle): boolean => handle.length === 2;

/**
 * The handle under the point, if any. Corners are grabbed within a square of
 * `cornerSize` around them; edges anywhere along the side, within
 * `edgeTolerance` of it. Corners win where the two overlap. On a small box,
 * both shrink to leave its middle free, so the item can still be moved.
 */
export const boxHandleAt = (
  box: Box,
  x: number,
  y: number,
  cornerSize: number,
  edgeTolerance: number
): BoxHandle | null => {
  const half = Math.min(cornerSize / 2, box.width / 3, box.height / 3);
  edgeTolerance = Math.min(edgeTolerance, box.width / 4, box.height / 4);
  for (const corner of CORNERS) {
    const p = handlePosition(box, corner);
    if (Math.abs(x - p.x) <= half && Math.abs(y - p.y) <= half) {
      return corner;
    }
  }

  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const withinX = x > left && x < right;
  const withinY = y > top && y < bottom;
  if (withinX && Math.abs(y - top) <= edgeTolerance) {
    return "n";
  }
  if (withinX && Math.abs(y - bottom) <= edgeTolerance) {
    return "s";
  }
  if (withinY && Math.abs(x - left) <= edgeTolerance) {
    return "w";
  }
  if (withinY && Math.abs(x - right) <= edgeTolerance) {
    return "e";
  }
  return null;
};

/** The direction each handle points to from the middle of the box, in degrees. */
const HANDLE_ANGLES: Record<BoxHandle, number> = {
  e: 0,
  se: 45,
  s: 90,
  sw: 135,
  w: 180,
  nw: 225,
  n: 270,
  ne: 315,
};

/**
 * The CSS cursor that says which way a handle resizes, on a box turned by
 * \`rotation\` degrees.
 */
export const boxHandleCursor = (handle: BoxHandle, rotation = 0): string => {
  // The direction the handle points to, from the middle of the box, turned
  // with it, then the resize cursor closest to it (each covers both ways).
  const angle = HANDLE_ANGLES[handle] + rotation;
  const step = ((Math.round(angle / 45) % 4) + 4) % 4;
  return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][step];
};

/**
 * The box after dragging one of its handles by (`dx`, `dy`) from where the
 * drag started. The opposite side (or corner) stays in place; the box never
 * gets smaller than `minSize`, rather than flipping over.
 *
 * With `keepAspect`, the box keeps its proportions: a corner follows whichever
 * axis was dragged the most, and an edge grows the other axis around the
 * middle of the box.
 */
export const resizeBox = (
  start: Box,
  handle: BoxHandle,
  dx: number,
  dy: number,
  options: { keepAspect?: boolean; minSize?: number } = {}
): Box => {
  const minSize = options.minSize ?? 1;
  let left = start.x;
  let right = start.x + start.width;
  let top = start.y;
  let bottom = start.y + start.height;

  if (handle.includes("w")) {
    left = Math.min(left + dx, right - minSize);
  }
  if (handle.includes("e")) {
    right = Math.max(right + dx, left + minSize);
  }
  if (handle.includes("n")) {
    top = Math.min(top + dy, bottom - minSize);
  }
  if (handle.includes("s")) {
    bottom = Math.max(bottom + dy, top + minSize);
  }

  const canKeepAspect = start.width > 0 && start.height > 0;
  if (!options.keepAspect || !canKeepAspect) {
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  // Scale both sides by the same factor, never below the minimum size.
  const minScale = minSize / Math.min(start.width, start.height);
  let scale: number;
  if (isCorner(handle)) {
    scale = Math.max(
      (right - left) / start.width,
      (bottom - top) / start.height
    );
  } else if (handle === "e" || handle === "w") {
    scale = (right - left) / start.width;
  } else {
    scale = (bottom - top) / start.height;
  }
  scale = Math.max(scale, minScale);
  const width = start.width * scale;
  const height = start.height * scale;

  // Anchor on the side opposite the handle; edges grow around the middle.
  const centerX = start.x + start.width / 2;
  const centerY = start.y + start.height / 2;
  const x = handle.includes("w")
    ? start.x + start.width - width
    : handle.includes("e")
      ? start.x
      : centerX - width / 2;
  const y = handle.includes("n")
    ? start.y + start.height - height
    : handle.includes("s")
      ? start.y
      : centerY - height / 2;
  return { x, y, width, height };
};

/**
 * Where a point of a box lands once the box becomes another one: the same
 * relative position. A flat box (no width or height) keeps the offset on
 * that axis instead.
 */
export const mapPoint = (
  point: { x: number; y: number },
  from: Box,
  to: Box
): { x: number; y: number } => ({
  x:
    from.width === 0
      ? to.x + (point.x - from.x)
      : to.x + ((point.x - from.x) / from.width) * to.width,
  y:
    from.height === 0
      ? to.y + (point.y - from.y)
      : to.y + ((point.y - from.y) / from.height) * to.height,
});

/**
 * Two corner points (an item stored as `x1, y1, x2, y2`) fitted to a box,
 * each staying on the side of the box it was on.
 */
export const fitPointsToBox = (
  points: { x1: number; y1: number; x2: number; y2: number },
  box: Box
): { x1: number; y1: number; x2: number; y2: number } => {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const firstIsLeft = points.x1 <= points.x2;
  const firstIsTop = points.y1 <= points.y2;
  return {
    x1: firstIsLeft ? left : right,
    x2: firstIsLeft ? right : left,
    y1: firstIsTop ? top : bottom,
    y2: firstIsTop ? bottom : top,
  };
};

/**
 * A box mapped from one box to another, like {@link mapPoint} does for a
 * point: used to resize every item of a group along with the group's box.
 */
export const mapBox = (box: Box, from: Box, to: Box): Box => {
  const a = mapPoint(box, from, to);
  const b = mapPoint(
    { x: box.x + box.width, y: box.y + box.height },
    from,
    to
  );
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
};

/** Whether every number of a box is finite (a custom item may get it wrong). */
export const isFiniteBox = (box: Box | null): box is Box =>
  box !== null &&
  Number.isFinite(box.x) &&
  Number.isFinite(box.y) &&
  Number.isFinite(box.width) &&
  Number.isFinite(box.height);

/**
 * The smallest box containing every given box, or `null` when there is none.
 * Boxes that are not finite are left out.
 */
export const unionBox = (boxes: (Box | null)[]): Box | null => {
  let union: Box | null = null;
  for (const box of boxes) {
    if (!isFiniteBox(box)) {
      continue;
    }
    if (!union) {
      union = { ...box };
      continue;
    }
    const right = Math.max(union.x + union.width, box.x + box.width);
    const bottom = Math.max(union.y + union.height, box.y + box.height);
    union.x = Math.min(union.x, box.x);
    union.y = Math.min(union.y, box.y);
    union.width = right - union.x;
    union.height = bottom - union.y;
  }
  return union;
};

/**
 * A move along one axis, of something from `start` to `start + size`, cut
 * short where it would go past what peers and imports accept
 * (`MAX_COORDINATE` either way); never turned back, should it be past already.
 */
const moveWithin = (delta: number, start: number, size: number): number =>
  Math.min(
    Math.max(delta, Math.min(0, -MAX_COORDINATE - start)),
    Math.max(0, MAX_COORDINATE - start - size)
  );

/**
 * A move by (`dx`, `dy`) of the items in `box`, cut short at the limits of
 * the world (see `moveWithin`).
 */
export const moveWithinWorld = (
  box: Box | null,
  dx: number,
  dy: number
): [number, number] =>
  box
    ? [moveWithin(dx, box.x, box.width), moveWithin(dy, box.y, box.height)]
    : [dx, dy];

/** A point moved to the nearest one within the limits of the world. */
export const inWorld = (x: number, y: number) => ({
  x: moveWithin(x, 0, 0),
  y: moveWithin(y, 0, 0),
});

/** `box` cut to the limits of the world (see `moveWithin`). */
export const clipToWorld = (box: Box): Box =>
  boxFromPoints(
    inWorld(box.x, box.y),
    inWorld(box.x + box.width, box.y + box.height)
  );

/**
 * Whether the boxes, turned by any angle about `pivot`, stay within the
 * limits of the world (see `moveWithin`): every point of a box stays within
 * the distance from the pivot to its centre, plus half its diagonal.
 */
export const turnsWithinWorld = (
  boxes: (Box | null)[],
  pivot: { x: number; y: number }
): boolean =>
  boxes.every(
    (box) =>
      !box ||
      Math.max(Math.abs(pivot.x), Math.abs(pivot.y)) +
        Math.hypot(
          box.x + box.width / 2 - pivot.x,
          box.y + box.height / 2 - pivot.y
        ) +
        Math.hypot(box.width, box.height) / 2 <=
        MAX_COORDINATE
  );

/**
 * Whether `inner` lies entirely inside `outer`.
 */
export const containsBox = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/**
 * The box spanned by two corner points, in any order (e.g. a marquee).
 */
export const boxFromPoints = (
  a: { x: number; y: number },
  b: { x: number; y: number }
): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});
