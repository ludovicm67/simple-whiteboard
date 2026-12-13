import getStroke from "perfect-freehand";
import type { Validator } from "./validate";

/**
 * Most outline edges any one horizontal or vertical line may cross in the
 * shape a freehand stroke fills. Filling costs about that many edges on each
 * row of pixels it covers. A stroke that passes the check on its points
 * (`MAX_STROKE_CROSSINGS`) crosses a line at most twice per pass on each side,
 * hence the factor of 4; the round caps perfect-freehand adds at each sharp
 * turn of a tiny zigzag reach hundreds of thousands, and seconds per redraw.
 */
export const MAX_OUTLINE_CROSSINGS = 4000; // 4 × MAX_STROKE_CROSSINGS

/**
 * Most points in the outline a freehand stroke fills. A real stroke of
 * `MAX_POINTS` points has a few times as many; a zigzag of tiny strokes gets
 * a round cap at each turn, millions of points that take seconds to check
 * and to fill on every redraw.
 */
export const MAX_OUTLINE_POINTS = 250_000;

/** The options of a freehand stroke that change the shape it fills. */
export interface FreehandShapeOptions {
  size?: number;
  smoothing?: number;
  thinning?: number;
  streamline?: number;
}

/**
 * How far the ink of a freehand stroke reaches from its points, at most.
 * perfect-freehand draws a point with a radius of
 * `size × (0.5 − thinning × (0.5 − pressure))`, the pressure between 0 and 1,
 * with its own defaults for the options left out.
 */
export const inkRadius = ({
  size = 16,
  thinning = 0.5,
}: FreehandShapeOptions): number =>
  Math.max(0, size) * (0.5 + Math.abs(thinning) / 2);

/**
 * The most edges of a closed outline that one line across `axis` crosses
 * (index 0 for `x = c` lines, 1 for `y = c`). Exact, at any scale: an edge
 * counts on the open range between its ends. Sorts the edge ends once.
 */
export const mostEdgesAcross = (
  outline: readonly (readonly number[])[],
  axis: 0 | 1
): number => {
  const count = outline.length;
  if (count < 2) {
    return 0;
  }
  const starts = new Float64Array(count);
  const ends = new Float64Array(count);
  let edges = 0;
  for (let i = 0; i < count; i++) {
    const a = outline[i][axis];
    const b = outline[(i + 1) % count][axis];
    if (a !== b) {
      starts[edges] = Math.min(a, b);
      ends[edges] = Math.max(a, b);
      edges++;
    }
  }
  const sortedStarts = starts.subarray(0, edges).sort();
  const sortedEnds = ends.subarray(0, edges).sort();
  let active = 0;
  let most = 0;
  let ended = 0;
  for (let i = 0; i < edges; i++) {
    while (ended < edges && sortedEnds[ended] <= sortedStarts[i]) {
      active--;
      ended++;
    }
    active++;
    most = Math.max(most, active);
  }
  return most;
};

/**
 * Wraps the validator of a freehand item's data (`{ path, options }`): once
 * that passes, builds the outline the item fills, with the same options, and
 * refuses it if it has more than `MAX_OUTLINE_POINTS` points, or if a line
 * crosses more than `MAX_OUTLINE_CROSSINGS` of its edges.
 */
export const fillableStroke =
  (data: Validator): Validator =>
  (value, path) => {
    const problem = data(value, path);
    if (problem) {
      return problem;
    }
    const { path: points, options } = value as {
      path: { x: number; y: number }[];
      options: FreehandShapeOptions;
    };
    // Only what the item keeps: its points' coordinates, its shape options.
    const outline = getStroke(
      points.map(({ x, y }) => ({ x, y })),
      {
        size: options.size,
        smoothing: options.smoothing,
        thinning: options.thinning,
        streamline: options.streamline,
      }
    );
    // Checked first: sorting millions of edges takes seconds on its own.
    if (outline.length > MAX_OUTLINE_POINTS) {
      return `${path}.path must not fill an outline of over ${MAX_OUTLINE_POINTS} points`;
    }
    return mostEdgesAcross(outline, 0) > MAX_OUTLINE_CROSSINGS ||
      mostEdgesAcross(outline, 1) > MAX_OUTLINE_CROSSINGS
      ? `${path}.path must not fill a shape whose outline crosses a line more than ${MAX_OUTLINE_CROSSINGS} times`
      : null;
  };
