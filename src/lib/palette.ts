/**
 * The preset colours offered in the tool options. Each palette fills one row
 * of the options panel, next to the custom colour picker.
 */

/** Stroke and text colours. */
export const STROKE_COLORS = [
  "#000000",
  "#ff1a40",
  "#29b312",
  "#135aa0",
  "#fc8653",
  "#8b3fd9",
];

/** Fill colours for the shapes that can be filled. */
export const FILL_COLORS = [
  "transparent",
  "#ff8dad",
  "#9bff8c",
  "#8fddff",
  "#ffc7a9",
  "#d3b8ff",
];

/** Sticky-note paper colours. */
export const NOTE_COLORS = [
  "#ffe084",
  "#ffc2d1",
  "#b8f2c9",
  "#a9d5ff",
  "#ffd7a8",
  "#dccbff",
];

/**
 * Whether a colour is a plain `#rrggbb` hex colour: the only form a colour
 * input accepts, and the only form put in a style attribute (a colour from a
 * peer is any string).
 */
export const isHexColor = (color: string): boolean =>
  /^#[0-9a-f]{6}$/i.test(color);
