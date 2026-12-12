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

/**
 * The translation keys naming the palette, so a swatch announces "Red" (in
 * the board's language) rather than "#ff1a40".
 */
const COLOR_NAME_KEYS: Record<string, string> = {
  transparent: "color-none",
  // Stroke palette
  "#000000": "color-black",
  "#ff1a40": "color-red",
  "#29b312": "color-green",
  "#135aa0": "color-blue",
  "#fc8653": "color-orange",
  "#8b3fd9": "color-violet",
  // Fill palette
  "#ff8dad": "color-pink",
  "#9bff8c": "color-light-green",
  "#8fddff": "color-light-blue",
  "#ffc7a9": "color-peach",
  "#d3b8ff": "color-lavender",
  // Sticky-note paper
  "#ffe084": "color-yellow",
  "#ffc2d1": "color-pink",
  "#b8f2c9": "color-mint",
  "#a9d5ff": "color-sky-blue",
  "#ffd7a8": "color-peach",
  "#dccbff": "color-lavender",
};

/**
 * The name of a colour: its translation for a palette colour, otherwise the
 * colour itself.
 *
 * @param color The colour.
 * @param t Translates a key.
 */
export const colorName = (
  color: string,
  t: (key: string) => string
): string => {
  const key = COLOR_NAME_KEYS[color.toLowerCase()];
  return key ? t(key) : color;
};
