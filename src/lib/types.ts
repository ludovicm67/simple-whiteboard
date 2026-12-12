import { RoughCanvas as LocalRoughCanvas } from "roughjs/bin/canvas";
import { Options as LocalRoughCanvasOptions } from "roughjs/bin/core";
import { CoordsContext } from "./coords";

/**
 * Interface for the drawing context.
 */
export interface DrawingContext {
  canvas: CanvasRenderingContext2D;
  roughCanvas: RoughCanvas;
  coords: CoordsContext;
  /**
   * Ask for the board to be drawn again, e.g. once an item's asynchronous
   * resource (a picture) has loaded. Absent for one-off renders such as
   * exports, which wait for every item to be ready instead.
   */
  requestRedraw?: () => void;
  /**
   * The colour to draw in place of an item's colour, on the dark theme.
   * Absent on the light theme and for exports, which keep the items' own
   * colours. A custom item passes each colour it draws with through it when
   * it is set (`context.color?.(color) ?? color`), for strokes, fills and text
   * alike, and keeps its own data unchanged.
   */
  color?: (color: string) => string;
}

/**
 * Bounding rectangle.
 */
export interface BoundingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Point = {
  x: number;
  y: number;
};

export type RoughCanvas = LocalRoughCanvas;
export type RoughCanvasOptions = LocalRoughCanvasOptions;

export type ResizeHandle = { name: string; x: number; y: number };
