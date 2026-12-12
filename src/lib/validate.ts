/**
 * Small, dependency-free validators for item data that comes from outside the
 * board: a peer's change, a saved document, the host app. Each tool describes
 * the shape of its items' data with them, and the board refuses an item whose
 * data does not match before building it, instead of drawing garbage, failing
 * on every frame, or freezing on absurd sizes.
 *
 * The limits are far beyond anything the built-in tools produce: they only
 * exist to keep one bad item from making the page unusable.
 */

/** Largest absolute world coordinate (also bounds the size of a shape). */
export const MAX_COORDINATE = 1_000_000;

/** Most points in a freehand stroke. */
export const MAX_POINTS = 100_000;

/** Longest text content (text items and sticky notes). */
export const MAX_TEXT_LENGTH = 100_000;

/** Longest short string, such as a colour or a font family. */
export const MAX_SHORT_STRING_LENGTH = 200;

/**
 * Checks a value: returns a description of what is wrong with it (naming it
 * with `path`), or `null` when it is fine.
 */
export type Validator = (value: unknown, path: string) => string | null;

/** A finite number between `min` and `max` (inclusive). */
export const number =
  (min = -Number.MAX_VALUE, max = Number.MAX_VALUE): Validator =>
  (value, path) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
      ? null
      : `${path} must be a number between ${min} and ${max}`;

/** A world coordinate. */
export const coordinate: Validator = number(-MAX_COORDINATE, MAX_COORDINATE);

/** A string of at most `maxLength` characters. */
export const string =
  (maxLength = MAX_SHORT_STRING_LENGTH): Validator =>
  (value, path) =>
    typeof value === "string" && value.length <= maxLength
      ? null
      : `${path} must be a string of at most ${maxLength} characters`;

/** A boolean. */
export const boolean: Validator = (value, path) =>
  typeof value === "boolean" ? null : `${path} must be a boolean`;

/** Accept `undefined` as well. */
export const optional =
  (validator: Validator): Validator =>
  (value, path) =>
    value === undefined ? null : validator(value, path);

/** Accept `null` as well. */
export const nullable =
  (validator: Validator): Validator =>
  (value, path) =>
    value === null ? null : validator(value, path);

/** An array of at most `maxLength` values, each checked by `item`. */
export const arrayOf =
  (item: Validator, maxLength: number, minLength = 0): Validator =>
  (value, path) => {
    if (!Array.isArray(value)) {
      return `${path} must be an array`;
    }
    if (value.length < minLength) {
      return `${path} must have at least ${minLength} entries`;
    }
    if (value.length > maxLength) {
      return `${path} must have at most ${maxLength} entries`;
    }
    for (let i = 0; i < value.length; i++) {
      const error = item(value[i], `${path}[${i}]`);
      if (error) {
        return error;
      }
    }
    return null;
  };

/**
 * A plain object whose listed fields are checked. Other fields are allowed
 * (they are kept as they are), and an unlisted field can be checked with
 * `rest`, e.g. to make sure every other option is at least a sane value.
 */
export const object =
  (
    fields: Record<string, Validator>,
    rest?: Validator
  ): Validator =>
  (value, path) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return `${path} must be an object`;
    }
    const record = value as Record<string, unknown>;
    for (const [key, validator] of Object.entries(fields)) {
      const error = validator(record[key], `${path}.${key}`);
      if (error) {
        return error;
      }
    }
    if (rest) {
      for (const [key, field] of Object.entries(record)) {
        // Own keys only: `in` would also find `toString`, `constructor`, …
        // on the prototype, and let them through unchecked.
        if (!Object.hasOwn(fields, key)) {
          const error = rest(field, `${path}.${key}`);
          if (error) {
            return error;
          }
        }
      }
    }
    return null;
  };

/**
 * A copy of `value` with only the given keys (those it has). Validators let
 * unknown keys through; items keep their options through this, so that such
 * keys are not kept, exported, copied and sent on to every peer.
 */
export const pick = <T extends object>(
  value: T,
  keys: readonly (keyof T)[]
): T => {
  const picked = {} as T;
  for (const key of keys) {
    if (value[key] !== undefined) {
      picked[key] = value[key];
    }
  }
  return picked;
};

/** A point in world coordinates. */
export const point: Validator = object({ x: coordinate, y: coordinate });

/**
 * A copy of a list of points with only their coordinates: a point may carry
 * any other key (validators let them through), kept by reference otherwise.
 */
export const pointsOf = (
  path: readonly { x: number; y: number }[]
): { x: number; y: number }[] => path.map(({ x, y }) => ({ x, y }));

/**
 * Any value that may sit in a set of drawing options: a short string, a
 * boolean, a bounded number, or a short list of numbers (e.g. `strokeLineDash`).
 */
export const optionValue: Validator = (value, path) => {
  if (value === undefined || value === null || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "string") {
    return string()(value, path);
  }
  if (typeof value === "number") {
    return number(-MAX_COORDINATE, MAX_COORDINATE)(value, path);
  }
  if (Array.isArray(value)) {
    return arrayOf(number(0, 1000), 16)(value, path);
  }
  return `${path} must be a string, a number, a boolean or a list of numbers`;
};

/**
 * Rough.js drawing options. The numbers that decide how much work drawing a
 * shape takes, or how wild it looks, are kept to sane ranges; any other option
 * must at least be a plain value.
 */
export const roughOptions: Validator = object(
  {
    strokeWidth: optional(number(0, 100)),
    roughness: optional(number(0, 10)),
    bowing: optional(number(-10, 10)),
    // Rough.js reads a negative gap or weight as "derive from the stroke".
    // How many fill lines a shape takes, and its fill style, are kept in check
    // when it is drawn (see `fillOptions`), so that no item is refused.
    hachureGap: optional(number(-1, 1000)),
    fillWeight: optional(number(-1, 100)),
    hachureAngle: optional(number(-360, 360)),
    curveStepCount: optional(number(1, 100)),
    curveFitting: optional(number(0, 1)),
    maxRandomnessOffset: optional(number(0, 100)),
    simplification: optional(number(0, 1)),
    dashOffset: optional(number(-1, 1000)),
    dashGap: optional(number(-1, 1000)),
    zigzagOffset: optional(number(-1, 1000)),
    stroke: optional(string()),
    fill: optional(string()),
    fillStyle: optional(string()),
    seed: optional(number(0, 2 ** 31)),
    disableMultiStroke: optional(boolean),
    disableMultiStrokeFill: optional(boolean),
    preserveVertices: optional(boolean),
  },
  optionValue
);

/**
 * The Rough.js options a shape keeps: the ones checked above. Any other one
 * (accepted, so that no item is refused) is dropped: a tiny line dash takes
 * WebKit seconds to draw, and some values make Rough.js throw mid-drawing.
 */
export const ROUGH_OPTION_KEYS = [
  "strokeWidth",
  "roughness",
  "bowing",
  "hachureGap",
  "fillWeight",
  "hachureAngle",
  "curveStepCount",
  "curveFitting",
  "maxRandomnessOffset",
  "simplification",
  "dashOffset",
  "dashGap",
  "zigzagOffset",
  "stroke",
  "fill",
  "fillStyle",
  "seed",
  "disableMultiStroke",
  "disableMultiStrokeFill",
  "preserveVertices",
] as const;

/** A copy of a shape's Rough.js options, with only the kept ones. */
export const roughOptionsOf = <T extends object>(options: T): T =>
  pick(options, ROUGH_OPTION_KEYS as readonly string[] as (keyof T)[]);

/**
 * Check a value against a validator.
 *
 * @returns What is wrong with it, or `null` when it is valid.
 */
export const validate = (
  value: unknown,
  validator: Validator,
  path = "data"
): string | null => validator(value, path);

/** An angle in degrees (any number of turns, either way). */
export const angle: Validator = number(-MAX_COORDINATE, MAX_COORDINATE);
