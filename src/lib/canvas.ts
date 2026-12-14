/**
 * Small drawing helpers shared by the renderer and the items, plus the sizes of
 * the selection UI that both the renderer (which draws it) and the pointer tool
 * (which lets you grab it) need to agree on.
 */

import type { Drawable } from "roughjs/bin/core";
import type { DrawingContext } from "./types";

/**
 * Padding (in canvas pixels) added around an item's bounding box when drawing
 * its hover/selection box. It gives the box a bit of breathing room, and covers
 * the few pixels by which the sketchy (Rough.js) strokes wobble outside of the
 * exact geometry they are drawn from. Being expressed in canvas pixels, it
 * stays visually constant at any zoom level — just like that wobble.
 */
export const BOX_PADDING = 4;

/**
 * How far from an item (in canvas pixels) the pointer still hovers and picks
 * it, so thin strokes do not need pixel-perfect aim.
 */
export const HIT_TOLERANCE = 6;

/** Size, in canvas pixels, of the square resize handles. */
export const RESIZE_HANDLE_SIZE = 8;

/**
 * How far from a side of the selection box (in canvas pixels) the pointer
 * grabs that side to resize the item along one axis: a band 24 pixels
 * thick, as large as the corner targets (on a small box, it narrows to leave
 * the middle free to move the item).
 */
export const EDGE_HIT_TOLERANCE = 12;

/** The smallest size (in canvas pixels) a resized item can get. */
export const MIN_RESIZE_SIZE = 4;

/**
 * Size, in canvas pixels, of the area that grabs a resize handle. It is larger
 * than the handle itself so that handles stay comfortable to hit — with a
 * mouse or a finger — at any zoom level: at least 24 pixels, the minimum
 * target size of WCAG 2.2.
 */
export const RESIZE_HANDLE_HIT_SIZE = 24;

/**
 * How far above the selection box (in canvas pixels) the handle that turns
 * the selection sits, and how close to it (in canvas pixels) the pointer
 * grabs it.
 */
export const ROTATE_HANDLE_OFFSET = 24;
export const ROTATE_HANDLE_HIT_RADIUS = 12;

/** The name of the handle that turns the selection, when hovered. */
export const ROTATE_HANDLE = "rotate";

/** Turning with Shift held snaps to multiples of this angle, in degrees. */
export const ROTATION_SNAP = 15;

/**
 * Draw a rounded rectangle path on the given context.
 *
 * The path is only built, not painted: it is up to the caller to `fill()`
 * and/or `stroke()` it.
 */
export const roundedRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  // `roundRect` is available in every evergreen browser; fall back just in case.
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

/**
 * Run `draw` with the canvas set up to draw in world coordinates: the current
 * pan and zoom are applied as a transform, on top of the existing one (the
 * renderer's pixel-ratio scale, for instance).
 *
 * Items use it to draw a shape built once in world coordinates and cached (a
 * Rough.js drawable, a `Path2D`), instead of recomputing it in screen
 * coordinates on every frame.
 *
 * @param context The drawing context.
 * @param draw Draws in world coordinates.
 */
export const drawInWorld = (
  context: DrawingContext,
  draw: (canvas: CanvasRenderingContext2D) => void
): void => {
  const { canvas, coords } = context;
  const origin = coords.convertToCanvas(0, 0);
  const zoom = coords.getZoom();
  canvas.save();
  try {
    canvas.translate(origin.x, origin.y);
    canvas.scale(zoom, zoom);
    draw(canvas);
  } finally {
    canvas.restore();
  }
};

/**
 * The colour to draw for an item's colour: the colour itself, or its dark
 * theme counterpart while the board is dark.
 */
export const themeColor = (context: DrawingContext, color: string): string =>
  // A custom item may not have a colour at all: drawn as it is.
  context.color && typeof color === "string" ? context.color(color) : color;

/**
 * Draw a Rough.js drawable in the board's theme. The drawable (often cached by
 * the item) is left untouched: only the colours of this one draw change.
 */
export const drawRough = (context: DrawingContext, drawable: Drawable): void => {
  const { color, roughCanvas } = context;
  const options = safeDrawOptions(drawable.options);
  if (!color) {
    roughCanvas.draw({ ...drawable, options });
    return;
  }
  const { stroke, fill } = options;
  roughCanvas.draw({
    ...drawable,
    options: {
      ...options,
      stroke: stroke && color(stroke),
      fill: fill && color(fill),
    },
  });
};

/**
 * A dash pattern Rough.js can draw quickly, or nothing. Rough.js passes it to
 * `setLineDash`, which throws on anything but numbers, and a pattern of tiny
 * dashes takes some browsers seconds to draw along a long line.
 */
const safeLineDash = (dash: unknown): number[] | undefined => {
  if (!Array.isArray(dash) || dash.length > 16) {
    return undefined;
  }
  const valid = dash.every(
    (value) => typeof value === "number" && Number.isFinite(value) && value >= 0
  );
  const length = valid
    ? dash.reduce((sum: number, value) => sum + value, 0)
    : 0;
  return length >= 1 ? dash : undefined;
};

/**
 * The options of a drawable without the ones that make Rough.js throw half-way
 * through drawing it, which would leave the canvas state saved but never
 * restored (skewing everything drawn after it) or stall the page.
 */
const safeDrawOptions = (options: Drawable["options"]): Drawable["options"] => {
  const { fixedDecimalPlaceDigits: digits } = options;
  return {
    ...options,
    strokeLineDash: safeLineDash(options.strokeLineDash),
    fillLineDash: safeLineDash(options.fillLineDash),
    fixedDecimalPlaceDigits:
      Number.isInteger(digits) && digits! >= 0 && digits! <= 100
        ? digits
        : undefined,
  };
};

/**
 * The most hachure lines a filled shape is drawn with, counted as lines one
 * unit thick (a line twice as thick costs twice as much to draw, and a
 * cross-hatch draws every line twice). Rough.js draws one line every
 * `hachureGap` units across the shape, so a huge shape with a small gap
 * would take millions of operations to draw: the gap grows instead.
 */
export const MAX_FILL_LINES = 2000;

/** The fill styles whose drawing cost only grows with the number of lines. */
const FILL_STYLES = new Set(["hachure", "solid", "cross-hatch"]);

/**
 * The stroke width a shape is drawn with to stay inside its box, whose
 * smallest side is `size`: at most half of it, so a box too small for its
 * stroke shows as a solid block filling it, and at least a hairline (one
 * unit, when the stroke is that wide) so a flat box still shows.
 */
export const strokeInside = (strokeWidth: number, size: number): number =>
  Math.max(Math.min(strokeWidth, size / 2), Math.min(strokeWidth, 1));

/**
 * Rough.js options for a filled shape of `width` × `height`: the defaults
 * (a 6-unit hachure gap, 1-unit lines), then the item's own options, with
 * the gap widened so that at most `MAX_FILL_LINES` lines are drawn (and so
 * that lines never overlap), and an unknown fill style drawn as hachure.
 */
export const fillOptions = <
  T extends { hachureGap?: number; fillStyle?: string; strokeWidth?: number }
>(
  options: T,
  width: number,
  height: number
): T & { hachureGap: number; fillWeight: number } => {
  const merged = { hachureGap: 6, fillWeight: 1, ...options };
  if (merged.fillStyle !== undefined && !FILL_STYLES.has(merged.fillStyle)) {
    merged.fillStyle = "hachure";
  }
  const extent = Math.max(Math.abs(width), Math.abs(height));
  // A negative gap means "derived from the stroke width" to Rough.js: the
  // default is used instead, which does not depend on it. A negative weight
  // is half the stroke width to it.
  const gap = merged.hachureGap > 0 ? merged.hachureGap : 6;
  const weight =
    merged.fillWeight < 0 ? (merged.strokeWidth ?? 1) / 2 : merged.fillWeight;
  const cost =
    Math.max(1, weight) * (merged.fillStyle === "cross-hatch" ? 2 : 1);
  merged.hachureGap = Math.max(gap, weight, (extent * cost) / MAX_FILL_LINES);
  return merged;
};
