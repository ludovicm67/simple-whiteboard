/**
 * Geometry of rotated items. An item is rotated (in degrees, clockwise on
 * screen) around the centre of its own box: its shape, hit tests and resize
 * all stay in that unrotated frame, and the points coming from the screen are
 * brought into it with {@link toLocalPoint}.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

const RADIANS_PER_DEGREE = Math.PI / 180;

/** An angle in degrees, brought into [0, 360). */
export const normalizeDegrees = (degrees: number): number => {
  const normalized = ((degrees % 360) + 360) % 360;
  // Avoid "-0" and a full turn that rounding left just under 360.
  return normalized === 0 || 360 - normalized < 1e-9 ? 0 : normalized;
};

/** The centre of a box. */
export const boxCenter = (box: Box): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** A point rotated by `degrees` (clockwise on screen) around `pivot`. */
export const rotatePoint = (
  point: Point,
  pivot: Point,
  degrees: number
): Point => {
  if (degrees === 0) {
    return { x: point.x, y: point.y };
  }
  const angle = degrees * RADIANS_PER_DEGREE;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
};

/**
 * A point of the board, in the frame of a box rotated by `degrees` around its
 * centre: where it would be if the box were not rotated.
 */
export const toLocalPoint = (point: Point, box: Box, degrees: number): Point =>
  rotatePoint(point, boxCenter(box), -degrees);

/** The four corners of a box rotated around its centre, clockwise from the top-left. */
export const rotatedCorners = (box: Box, degrees: number): Point[] => {
  const center = boxCenter(box);
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ].map((corner) => rotatePoint(corner, center, degrees));
};

/** The axis-aligned box around a box rotated around its centre. */
export const rotatedBounds = (box: Box, degrees: number): Box => {
  if (normalizeDegrees(degrees) === 0) {
    return { ...box };
  }
  const corners = rotatedCorners(box, degrees);
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** The direction from `pivot` to `point`, in degrees (0 points right). */
export const angleFrom = (pivot: Point, point: Point): number =>
  Math.atan2(point.y - pivot.y, point.x - pivot.x) / RADIANS_PER_DEGREE;

/** An angle snapped to the nearest multiple of `step` degrees. */
export const snapDegrees = (degrees: number, step: number): number =>
  Math.round(degrees / step) * step;

/**
 * Where a rotated box goes when it is resized in its own frame.
 *
 * `resized` is the new box in the frame of `start` (e.g. the start box with
 * one side dragged). As the rotation turns around the box's centre, and the
 * centre moves with the resize, the new box is shifted so that what did not
 * move in its frame (the opposite side or corner) stays where it was on the
 * board.
 *
 * @param start The box before the resize.
 * @param resized The resized box, in the frame of `start`.
 * @param degrees The rotation of the box.
 * @returns The box to give the item, which keeps its rotation.
 */
export const resizeRotatedBox = (
  start: Box,
  resized: Box,
  degrees: number
): Box => {
  const center = rotatePoint(boxCenter(resized), boxCenter(start), degrees);
  return {
    x: center.x - resized.width / 2,
    y: center.y - resized.height / 2,
    width: resized.width,
    height: resized.height,
  };
};
