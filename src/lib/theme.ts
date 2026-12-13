/**
 * The colour theme of the whiteboard: always light, always dark, or following
 * the system preference.
 */
export type Theme = "light" | "dark" | "auto";

/** How much the dark theme inverts a colour (1 would be a full inversion). */
const INVERT = 0.93;

/**
 * The `hue-rotate(180deg)` colour matrix from the Filter Effects spec, which
 * turns the hues of an inverted colour back to where they were.
 */
const HUE_ROTATE_180 = [
  [-0.574, 1.43, 0.144],
  [0.426, 0.43, 0.144],
  [0.426, 1.43, -0.856],
];

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const toHex = (value: number): string =>
  Math.round(clamp01(value) * 255)
    .toString(16)
    .padStart(2, "0");

/**
 * Read a colour as RGBA channels between 0 and 1, or `null` when it is not in
 * a form this module understands (hex or `rgb()`/`rgba()`).
 */
export const parseColor = (
  color: string
): [number, number, number, number] | null => {
  const value = color.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) {
      digits = [...digits].map((digit) => digit + digit).join("");
    }
    const channel = (index: number) =>
      parseInt(digits.slice(index * 2, index * 2 + 2), 16) / 255;
    return [
      channel(0),
      channel(1),
      channel(2),
      digits.length === 8 ? channel(3) : 1,
    ];
  }

  const rgb =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
      value
    );
  if (rgb) {
    const alpha =
      rgb[4] === undefined
        ? 1
        : rgb[4].endsWith("%")
          ? parseFloat(rgb[4]) / 100
          : parseFloat(rgb[4]);
    return [
      clamp01(parseFloat(rgb[1]) / 255),
      clamp01(parseFloat(rgb[2]) / 255),
      clamp01(parseFloat(rgb[3]) / 255),
      clamp01(alpha),
    ];
  }

  if (value === "black") {
    return [0, 0, 0, 1];
  }
  if (value === "white") {
    return [1, 1, 1, 1];
  }
  return null;
};

/**
 * Whether a colour is dark enough for light text to read better on it than
 * dark text: its relative luminance (WCAG) is below the point where white and
 * near-black text have the same contrast. `false` for a colour in a form
 * `parseColor` cannot read.
 */
export const isDarkColor = (color: string): boolean => {
  const parsed = typeof color === "string" ? parseColor(color) : null;
  if (!parsed) {
    return false;
  }
  const [r, g, b] = parsed.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.22;
};

// Drawing asks for the same few colours over and over: remember them.
const cache = new Map<string, string>();
const CACHE_LIMIT = 512;

/**
 * The colour to draw on the dark theme in place of a colour picked on the
 * light one.
 *
 * Its lightness is inverted while its hue is kept, the same as the CSS filter
 * `invert(93%) hue-rotate(180deg)`: black ink turns light grey, white turns
 * near-black, and a red stays a (lighter) red. Only what is drawn changes; the
 * items keep the colours they were given, so exports and other viewers are not
 * affected. A colour in a form it cannot read is returned as is.
 */
export const toDarkColor = (color: string): string => {
  if (typeof color !== "string") {
    return color;
  }
  const known = cache.get(color);
  if (known !== undefined) {
    return known;
  }

  const parsed = parseColor(color);
  let result = color;
  if (parsed) {
    const [r, g, b, a] = parsed;
    const inverted = [r, g, b].map(
      (channel) => INVERT * (1 - channel) + (1 - INVERT) * channel
    );
    const rotated = HUE_ROTATE_180.map((row) =>
      row.reduce((sum, factor, index) => sum + factor * inverted[index], 0)
    );
    result = `#${rotated.map(toHex).join("")}${a < 1 ? toHex(a) : ""}`;
  }

  if (cache.size >= CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(color, result);
  return result;
};
