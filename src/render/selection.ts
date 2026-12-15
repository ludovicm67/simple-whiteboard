import type { CoordsContext } from "../lib/coords";
import type { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import type { Point } from "../lib/types";
import {
  BOX_PADDING,
  RESIZE_HANDLE_SIZE,
  ROTATE_HANDLE,
  ROTATE_HANDLE_OFFSET,
  roundedRectPath,
} from "../lib/canvas";
import {
  BOX_HANDLE_PREFIX,
  boxHandles,
  isCorner,
  type Box,
} from "../lib/selectionBox";
import { groupBox } from "../lib/group";

/** Thickness of the selection outline, in canvas pixels. */
const OUTLINE_WIDTH = 1.5;

/** The hover outline: thinner and fainter than the selection. */
const HOVER_OUTLINE_WIDTH = 1;
const HOVER_ALPHA = 0.55;

/**
 * Lines and arrows are outlined by a soft band along their path rather than
 * by a box: its width and opacity, for the selection and for hover.
 */
const PATH_WIDTH = 10;
const PATH_ALPHA = 0.25;
const PATH_HOVER_ALPHA = 0.14;

/** Corner radius of the square handles. */
const HANDLE_RADIUS = 2;

/** How much a hovered handle grows, in canvas pixels. */
const HANDLE_HOVER_GROWTH = 2;

/** The edge handles: small pills in the middle of each side. */
const EDGE_HANDLE_LENGTH = 16;
const EDGE_HANDLE_THICKNESS = 6;

/**
 * Edge handles are only drawn on sides at least this long (in canvas pixels),
 * so small items are not crowded with handles. Their sides still resize.
 */
const EDGE_HANDLE_MIN_SIDE = 64;

/** The round handles at the ends of a line or an arrow, and on its bends. */
const POINT_HANDLE_RADIUS = 5;

/** The handles in the middle of each piece of a line, which add a bend. */
const ADD_HANDLE_RADIUS = 3.5;
const ADD_HANDLE_ALPHA = 0.6;

/** The colours the selection is drawn with, from the whiteboard's tokens. */
export interface SelectionColors {
  accent: string;
  /** Fill of an idle handle. */
  surface: string;
}

export interface SelectionOptions {
  /** The quiet hover outline, rather than the selection. */
  hover?: boolean;
  /** Whether to draw the resize handles. */
  handles?: boolean;
  /** Name of the handle under the pointer, highlighted. */
  hoveredHandle?: string | null;
  /** Whether to draw the handle that turns the item (or the group). */
  rotateHandle?: boolean;
}

/** The round handle that turns the selection, and its stem. */
const ROTATE_HANDLE_RADIUS = 5;

/**
 * Outline an item as selected (or hovered): a thin box with eight handles for
 * items resized with their box, a soft band with a handle at each end for
 * lines and arrows, and a box with the item's own handles otherwise.
 */
export const drawSelection = (
  context: CanvasRenderingContext2D,
  item: WhiteboardItem<WhiteboardItemType>,
  coords: CoordsContext,
  colors: SelectionColors,
  options: SelectionOptions = {}
): void => {
  // A turned item is outlined in its own frame, turned like it.
  const rotation = item.getRotation();
  const bounds = rotation === 0 ? null : item.getBoundingBox();
  if (!bounds) {
    drawUnrotatedSelection(context, item, coords, colors, options);
    return;
  }
  const center = coords.convertToCanvas(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  );
  context.save();
  context.translate(center.x, center.y);
  context.rotate((rotation * Math.PI) / 180);
  context.translate(-center.x, -center.y);
  drawUnrotatedSelection(context, item, coords, colors, options);
  context.restore();
};

/** The selection of an item, in its own (unrotated) frame. */
const drawUnrotatedSelection = (
  context: CanvasRenderingContext2D,
  item: WhiteboardItem<WhiteboardItemType>,
  coords: CoordsContext,
  colors: SelectionColors,
  options: SelectionOptions
): void => {
  const path = item.getSelectionPath();
  if (path && path.length > 1) {
    drawPathOutline(context, path, coords, colors, options);
    if (options.handles) {
      item.getResizeHandles().forEach((handle) => {
        const { x, y } = coords.convertToCanvas(handle.x, handle.y);
        drawPointHandle(
          context,
          x,
          y,
          colors,
          handle.name === options.hoveredHandle,
          handle.kind === "add"
        );
      });
    }
    return;
  }

  const box = screenBox(item, coords);
  if (!box) {
    return;
  }
  drawBoxOutline(context, box, colors, options);
  if (options.rotateHandle) {
    drawRotateHandle(context, box, colors, options.hoveredHandle === ROTATE_HANDLE);
  }
  if (!options.handles) {
    return;
  }

  if (item.resizesAsBox()) {
    drawBoxHandles(context, box, colors, options.hoveredHandle ?? null);
    return;
  }

  // An item with handles of its own (a custom item).
  item.getResizeHandles().forEach((handle) => {
    const { x, y } = coords.convertToCanvas(handle.x, handle.y);
    drawSquareHandle(
      context,
      x,
      y,
      colors,
      handle.name === options.hoveredHandle
    );
  });
};

/**
 * Outline several selected items: each one quietly, and the group as a whole
 * with a box around them all, with eight handles when the group can be
 * resized.
 */
export const drawGroupSelection = (
  context: CanvasRenderingContext2D,
  items: WhiteboardItem<WhiteboardItemType>[],
  coords: CoordsContext,
  colors: SelectionColors,
  options: SelectionOptions = {}
): void => {
  items.forEach((item) =>
    drawSelection(context, item, coords, colors, { hover: true })
  );
  const bounds = groupBox(items);
  if (!bounds) {
    return;
  }
  const box = screenBoxOf(bounds, coords);
  drawBoxOutline(context, box, colors, {});
  if (options.rotateHandle) {
    drawRotateHandle(context, box, colors, options.hoveredHandle === ROTATE_HANDLE);
  }
  if (options.handles) {
    drawBoxHandles(context, box, colors, options.hoveredHandle ?? null);
  }
};

/**
 * The handle that turns the selection: a round handle above the middle of
 * the box's top side, joined to it by a short stem.
 */
const drawRotateHandle = (
  context: CanvasRenderingContext2D,
  box: Box,
  colors: SelectionColors,
  hovered: boolean
): void => {
  const x = box.x + box.width / 2;
  const y = box.y - ROTATE_HANDLE_OFFSET;
  context.save();
  context.strokeStyle = colors.accent;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(x, box.y);
  context.lineTo(x, y + ROTATE_HANDLE_RADIUS);
  context.stroke();
  context.restore();
  const radius = ROTATE_HANDLE_RADIUS + (hovered ? HANDLE_HOVER_GROWTH / 2 : 0);
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  paintHandle(context, colors, hovered);
};

/**
 * The eight handles of a selection box: squares on the corners, and pills on
 * the sides long enough to hold one (or when hovered).
 */
const drawBoxHandles = (
  context: CanvasRenderingContext2D,
  box: Box,
  colors: SelectionColors,
  hoveredHandle: string | null
): void => {
  boxHandles(box).forEach(({ handle, x, y }) => {
    const hovered = BOX_HANDLE_PREFIX + handle === hoveredHandle;
    if (isCorner(handle)) {
      drawSquareHandle(context, x, y, colors, hovered);
      return;
    }
    const horizontal = handle === "n" || handle === "s";
    const side = horizontal ? box.width : box.height;
    if (side >= EDGE_HANDLE_MIN_SIDE || hovered) {
      drawEdgeHandle(context, x, y, horizontal, colors, hovered);
    }
  });
};

/**
 * The item's box on screen, padded a little away from it and aligned on half
 * pixels so its thin outline stays crisp.
 */
const screenBox = (
  item: WhiteboardItem<WhiteboardItemType>,
  coords: CoordsContext
): Box | null => {
  const bounds = item.getBoundingBox();
  return bounds ? screenBoxOf(bounds, coords) : null;
};

/** A box in world coordinates, on screen (see `screenBox`). */
const screenBoxOf = (bounds: Box, coords: CoordsContext): Box => {
  const zoom = coords.getZoom();
  const { x, y } = coords.convertToCanvas(bounds.x, bounds.y);
  const left = Math.round(x - BOX_PADDING) + 0.5;
  const top = Math.round(y - BOX_PADDING) + 0.5;
  const right = Math.round(x + bounds.width * zoom + BOX_PADDING) + 0.5;
  const bottom = Math.round(y + bounds.height * zoom + BOX_PADDING) + 0.5;
  return { x: left, y: top, width: right - left, height: bottom - top };
};

const drawBoxOutline = (
  context: CanvasRenderingContext2D,
  box: Box,
  colors: SelectionColors,
  options: SelectionOptions
): void => {
  context.save();
  context.strokeStyle = colors.accent;
  context.globalAlpha = options.hover ? HOVER_ALPHA : 1;
  context.lineWidth = options.hover ? HOVER_OUTLINE_WIDTH : OUTLINE_WIDTH;
  context.strokeRect(box.x, box.y, box.width, box.height);
  context.restore();
};

const drawPathOutline = (
  context: CanvasRenderingContext2D,
  path: Point[],
  coords: CoordsContext,
  colors: SelectionColors,
  options: SelectionOptions
): void => {
  context.save();
  context.beginPath();
  path.forEach((point, index) => {
    const { x, y } = coords.convertToCanvas(point.x, point.y);
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  });
  context.strokeStyle = colors.accent;
  context.globalAlpha = options.hover ? PATH_HOVER_ALPHA : PATH_ALPHA;
  context.lineWidth = PATH_WIDTH;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke();
  context.restore();
};

/** A soft shadow that lifts the handles off the content under them. */
const withHandleShadow = (
  context: CanvasRenderingContext2D,
  draw: () => void
): void => {
  context.save();
  context.shadowColor = "rgba(15, 23, 42, 0.25)";
  context.shadowBlur = 3;
  context.shadowOffsetY = 1;
  draw();
  context.restore();
};

/** Fill the current path (with a shadow), then stroke it. */
const paintHandle = (
  context: CanvasRenderingContext2D,
  colors: SelectionColors,
  hovered: boolean
): void => {
  withHandleShadow(context, () => {
    context.fillStyle = hovered ? colors.accent : colors.surface;
    context.fill();
  });
  context.save();
  context.strokeStyle = colors.accent;
  context.lineWidth = OUTLINE_WIDTH;
  context.stroke();
  context.restore();
};

const drawSquareHandle = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  colors: SelectionColors,
  hovered: boolean
): void => {
  const size = RESIZE_HANDLE_SIZE + (hovered ? HANDLE_HOVER_GROWTH : 0);
  const left = Math.round(x - size / 2) + 0.5;
  const top = Math.round(y - size / 2) + 0.5;
  roundedRectPath(context, left, top, size, size, HANDLE_RADIUS);
  paintHandle(context, colors, hovered);
};

const drawEdgeHandle = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  horizontal: boolean,
  colors: SelectionColors,
  hovered: boolean
): void => {
  const grow = hovered ? HANDLE_HOVER_GROWTH : 0;
  const width = (horizontal ? EDGE_HANDLE_LENGTH : EDGE_HANDLE_THICKNESS) + grow;
  const height =
    (horizontal ? EDGE_HANDLE_THICKNESS : EDGE_HANDLE_LENGTH) + grow;
  const left = Math.round(x - width / 2) + 0.5;
  const top = Math.round(y - height / 2) + 0.5;
  roundedRectPath(
    context,
    left,
    top,
    width,
    height,
    Math.min(width, height) / 2
  );
  paintHandle(context, colors, hovered);
};

const drawPointHandle = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  colors: SelectionColors,
  hovered: boolean,
  adds = false
): void => {
  // A handle that adds a bend is smaller and faint until hovered.
  const radius =
    (adds ? ADD_HANDLE_RADIUS : POINT_HANDLE_RADIUS) +
    (hovered ? HANDLE_HOVER_GROWTH / 2 : 0);
  context.save();
  context.globalAlpha = adds && !hovered ? ADD_HANDLE_ALPHA : 1;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  paintHandle(context, colors, hovered);
  context.restore();
};

/** Fill opacity of the selection rectangle drawn by dragging. */
const MARQUEE_FILL_ALPHA = 0.08;

/**
 * The selection rectangle drawn by dragging on the empty canvas, in canvas
 * coordinates: a faint accent fill with a thin outline.
 */
export const drawMarquee = (
  context: CanvasRenderingContext2D,
  box: Box,
  accent: string
): void => {
  const left = Math.round(box.x) + 0.5;
  const top = Math.round(box.y) + 0.5;
  const width = Math.round(box.width);
  const height = Math.round(box.height);
  context.save();
  context.fillStyle = accent;
  context.globalAlpha = MARQUEE_FILL_ALPHA;
  context.fillRect(left, top, width, height);
  context.globalAlpha = 1;
  context.strokeStyle = accent;
  context.lineWidth = 1;
  context.strokeRect(left, top, width, height);
  context.restore();
};

/**
 * A small label next to the pointer, e.g. the angle while turning the
 * selection: a rounded pill in the tooltip colours.
 */
export const drawAngleLabel = (
  context: CanvasRenderingContext2D,
  label: string,
  at: { x: number; y: number },
  colors: { background: string; text: string }
): void => {
  context.save();
  context.font = "12px system-ui, sans-serif";
  const width = Math.ceil(context.measureText(label).width) + 12;
  const height = 20;
  const x = Math.round(at.x + 14);
  const y = Math.round(at.y + 14);
  roundedRectPath(context, x, y, width, height, height / 2);
  context.fillStyle = colors.background;
  context.fill();
  context.fillStyle = colors.text;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, x + width / 2, y + height / 2 + 0.5);
  context.restore();
};
