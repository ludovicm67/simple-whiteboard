import type { Point } from "./types";

/**
 * The curve of a bent line or arrow: it goes through every point given, in
 * order, as Rough.js draws it (`generator.curve()`): a Catmull-Rom spline
 * whose first and last points are doubled, made of one cubic Bézier piece
 * per pair of neighbouring points. Two points make a straight segment.
 */

/** A cubic Bézier piece: start, two control points, end. */
type Piece = [Point, Point, Point, Point];

/** How many straight steps each piece is flattened into. */
const STEPS = 16;

/** The Bézier pieces between neighbouring points. */
export const curvePieces = (points: readonly Point[]): Piece[] => {
  const p = [points[0], ...points, points[points.length - 1]];
  const pieces: Piece[] = [];
  for (let i = 1; i + 2 < p.length; i++) {
    const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    pieces.push([
      b,
      { x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6 },
      { x: c.x - (d.x - b.x) / 6, y: c.y - (d.y - b.y) / 6 },
      c,
    ]);
  }
  return pieces;
};

/** The point of a piece at `t`, from 0 (its start) to 1 (its end). */
export const pieceAt = ([a, b, c, d]: Piece, t: number): Point => {
  const u = 1 - t;
  const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return {
    x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
    y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
  };
};

/**
 * The curve as a polyline, close enough to draw outlines, hit-test and
 * measure it. Two points stay a single segment.
 */
export const flattenCurve = (points: readonly Point[]): Point[] => {
  if (points.length < 3) {
    return points.map(({ x, y }) => ({ x, y }));
  }
  const out = [points[0]];
  for (const piece of curvePieces(points)) {
    for (let step = 1; step <= STEPS; step++) {
      out.push(pieceAt(piece, step / STEPS));
    }
  }
  return out;
};

/** The point of the segment from `a` to `b` closest to `p`. */
const closestOnSegment = (p: Point, a: Point, b: Point): Point => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return { x: a.x + t * dx, y: a.y + t * dy };
};

/**
 * Which piece of the curve passes closest to a point: its index (the piece
 * between `points[index]` and `points[index + 1]`), the closest point on
 * it (on the flattened curve) and how far that is.
 */
export const closestPiece = (
  points: readonly Point[],
  target: Point
): { index: number; point: Point; distance: number } => {
  let best = { index: 0, point: points[0], distance: Infinity };
  curvePieces(points).forEach((piece, index) => {
    let previous = piece[0];
    for (let step = 1; step <= STEPS; step++) {
      const next = pieceAt(piece, step / STEPS);
      const point = closestOnSegment(target, previous, next);
      const distance = Math.hypot(point.x - target.x, point.y - target.y);
      if (distance < best.distance) {
        best = { index, point, distance };
      }
      previous = next;
    }
  });
  return best;
};

/**
 * The point the end of the curve comes from, to aim an arrowhead along it:
 * the last control point, or the point before the end when that one sits on
 * the end itself.
 */
export const endTangentFrom = (points: readonly Point[]): Point => {
  const end = points[points.length - 1];
  const pieces = curvePieces(points);
  const control = pieces[pieces.length - 1][2];
  return control.x === end.x && control.y === end.y
    ? points[points.length - 2]
    : control;
};
