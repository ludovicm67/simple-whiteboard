/**
 * What the demo page's `list_tools` and `describe_tool` WebMCP tools say about
 * each built-in whiteboard tool: the data of the items it draws, written by
 * hand from each tool's validator (`validateData`) and item code, so that a
 * browser agent can draw with it.
 *
 * Demo only: this module is not part of the published package.
 */

/** One field of an item's data. */
export interface FieldDoc {
  name: string;
  type: string;
  required: boolean;
  meaning: string;
}

/** How to draw with one tool. */
export interface ToolDoc {
  /** One line, for `list_tools`. */
  summary: string;
  /** Whether the tool's items can be added with `add_items`. */
  drawsItems: boolean;
  fields: FieldDoc[];
  examples: unknown[];
  tips: string[];
}

/** How coordinates work, repeated wherever positions are involved. */
export const COORDINATES_NOTE =
  "World coordinates: x grows to the right and y grows DOWNWARDS; one unit is " +
  "one CSS pixel at 100% zoom. The board is unbounded and (0, 0) is the centre " +
  "of the initial view. get_board returns the visible area (viewport) and its " +
  "centre: place new content around that centre so the user sees it.";

const ROTATION: FieldDoc = {
  name: "rotation",
  type: "number (degrees)",
  required: false,
  meaning:
    "Turn around the centre of the item's box, in degrees, clockwise on " +
    "screen. Leave it out (or 0) for an upright item.",
};

/** The Rough.js options of the shape tools. */
const roughOptions = (fill: boolean, strokeWidth: number): FieldDoc => ({
  name: "options",
  type: "object",
  required: true,
  meaning:
    "Rough.js drawing options (hand-drawn look). Pass {} for the defaults. " +
    `stroke: outline colour (CSS colour, default "#000000"); ` +
    `strokeWidth: 0 to 100 (default ${strokeWidth}); ` +
    (fill
      ? `fill: inside colour, "transparent" (default) or a CSS colour; ` +
        `fillStyle: "hachure" (default, sketchy lines), "solid" or "cross-hatch"; `
      : "") +
    "roughness: 0 (clean, straight lines) to 3 (wild), Rough.js default 1; " +
    "seed: a fixed number keeps the same wobble on every redraw. " +
    'Palette used by the toolbar: "#000000", "#ff1a40" (red), "#29b312" ' +
    '(green), "#135aa0" (blue), "#fc8653" (orange), "#8b3fd9" (violet)' +
    (fill
      ? '; fills "#ff8dad", "#9bff8c", "#8fddff", "#ffc7a9", "#d3b8ff".'
      : "."),
});

/** The optional bends of a line or an arrow. */
const BENDS: FieldDoc = {
  name: "points",
  type: "array of {x, y}",
  required: false,
  meaning:
    "Bends between the two ends, in order, world units: the line curves " +
    "smoothly through each of them. Up to 100; leave it out for a straight " +
    "line.",
};

const corners = (what: string): FieldDoc[] => [
  {
    name: "x1",
    type: "number",
    required: true,
    meaning: `x of one ${what}, world units`,
  },
  {
    name: "y1",
    type: "number",
    required: true,
    meaning: `y of one ${what}, world units`,
  },
  {
    name: "x2",
    type: "number",
    required: true,
    meaning: `x of the opposite ${what}, world units`,
  },
  {
    name: "y2",
    type: "number",
    required: true,
    meaning: `y of the opposite ${what}, world units`,
  },
];

/** The docs of the built-in tools, by tool name. */
export const TOOL_DOCS: Record<string, ToolDoc> = {
  rect: {
    summary: "Rectangle given by two opposite corners, optionally filled.",
    drawsItems: true,
    fields: [...corners("corner"), roughOptions(true, 1), ROTATION],
    examples: [
      {
        type: "rect",
        data: { x1: -100, y1: -60, x2: 100, y2: 60, options: {} },
      },
      {
        type: "rect",
        data: {
          x1: 0,
          y1: 0,
          x2: 160,
          y2: 80,
          options: {
            stroke: "#135aa0",
            strokeWidth: 2,
            fill: "#8fddff",
            fillStyle: "solid",
            roughness: 0.5,
          },
        },
      },
    ],
    tips: [
      "The corners may be given in any order; the box is from min to max.",
      "Coordinates go from -1,000,000 to 1,000,000.",
      "To frame an area the user should draw in, use a rectangle with the " +
        'default transparent fill, then pass its box as "region" to ' +
        "wait_for_changes and snapshot_region (and its id in ignoreIds).",
    ],
  },
  circle: {
    summary: "Circle given by its centre and diameter, optionally filled.",
    drawsItems: true,
    fields: [
      {
        name: "x",
        type: "number",
        required: true,
        meaning: "x of the CENTRE, world units",
      },
      {
        name: "y",
        type: "number",
        required: true,
        meaning: "y of the CENTRE, world units",
      },
      {
        name: "diameter",
        type: "number",
        required: true,
        meaning: "Diameter, 0 to 2,000,000 world units",
      },
      roughOptions(true, 1),
      ROTATION,
    ],
    examples: [
      { type: "circle", data: { x: 0, y: 0, diameter: 80, options: {} } },
      {
        type: "circle",
        data: {
          x: 200,
          y: 0,
          diameter: 50,
          options: { stroke: "#ff1a40", strokeWidth: 3 },
        },
      },
    ],
    tips: [
      "Only circles: there is no ellipse. x/y is the centre, not a corner.",
      "Its box is (x - diameter/2, y - diameter/2, diameter, diameter).",
    ],
  },
  line: {
    summary: "Line between two points, straight or curving through bends.",
    drawsItems: true,
    fields: [...corners("end"), BENDS, roughOptions(false, 1)],
    examples: [
      {
        type: "line",
        data: { x1: -100, y1: 0, x2: 100, y2: 0, options: {} },
      },
      {
        type: "line",
        data: {
          x1: 0,
          y1: 0,
          x2: 80,
          y2: 80,
          options: { stroke: "#ff1a40", strokeWidth: 4, roughness: 0 },
        },
      },
    ],
    tips: [
      "A line has no rotation of its own: turn it by moving its ends " +
        "(rotation must be left out or 0).",
      "An X mark is two lines: (x1, y1)-(x2, y2) and (x1, y2)-(x2, y1).",
      "A bend at the middle, pushed sideways, bows the line into an arc; " +
        "several bends make waves.",
    ],
  },
  arrow: {
    summary:
      "Arrow from (x1, y1) to (x2, y2), head at (x2, y2); straight or " +
      "curving through bends.",
    drawsItems: true,
    fields: [...corners("end"), BENDS, roughOptions(false, 2)],
    examples: [
      {
        type: "arrow",
        data: { x1: -100, y1: 0, x2: 100, y2: 0, options: {} },
      },
      {
        type: "arrow",
        data: {
          x1: 0,
          y1: 0,
          x2: 0,
          y2: 120,
          options: { stroke: "#135aa0", strokeWidth: 2, roughness: 0.5 },
        },
      },
      {
        type: "arrow",
        data: {
          x1: -100,
          y1: 0,
          x2: 100,
          y2: 0,
          points: [{ x: 0, y: -60 }],
          options: {},
        },
      },
    ],
    tips: [
      "The arrowhead is drawn at the second point (x2, y2), along the end " +
        "of the curve when it has bends.",
      "Like a line, an arrow has no rotation (leave it out or 0).",
      "draw_diagram draws boxes, labels and arrows between them for you.",
    ],
  },
  pen: {
    summary: "Freehand stroke through a list of points (pressure-like width).",
    drawsItems: true,
    fields: [
      {
        name: "path",
        type: "array of {x, y}",
        required: true,
        meaning:
          "The points of the stroke, in drawing order, world units. 1 to " +
          "100,000 points; one point draws a dot.",
      },
      {
        name: "options",
        type: "object",
        required: true,
        meaning:
          'color: CSS colour (default "#000000"); size: stroke diameter, 0 to ' +
          "500 (the tool uses 6); smoothing, thinning, streamline: -1 to 1 " +
          "(the tool uses 0.5 each; thinning 0 gives an even width).",
      },
      ROTATION,
    ],
    examples: [
      {
        type: "pen",
        data: {
          path: [
            { x: 0, y: 0 },
            { x: 10, y: -8 },
            { x: 20, y: -10 },
            { x: 30, y: -8 },
            { x: 40, y: 0 },
          ],
          options: { color: "#000000", size: 6 },
        },
      },
    ],
    tips: [
      "Put points a few units apart (2 to 10) for a smooth curve; the tool " +
        "fits a filled outline around them.",
      "A stroke that zigzags across one line more than 1000 times is refused.",
      "get_board summarizes long paths (point count, bounds and a few " +
        "sample points); use snapshot_region to see what a drawing looks like.",
    ],
  },
  text: {
    summary: "Text label (one or more lines, no wrapping).",
    drawsItems: true,
    fields: [
      {
        name: "x",
        type: "number",
        required: true,
        meaning: "Left edge of the text, world units",
      },
      {
        name: "y",
        type: "number",
        required: true,
        meaning:
          "Top of the first line, world units: the first baseline is at " +
          "y + fontSize, the next ones fontSize apart.",
      },
      {
        name: "content",
        type: "string",
        required: true,
        meaning: 'The text, up to 100,000 characters; "\\n" starts a new line.',
      },
      {
        name: "options",
        type: "object",
        required: true,
        meaning:
          "fontSize: 1 to 1000 (required; the tool uses 16); fontFamily: CSS " +
          'font family (default "sans-serif"); color: CSS colour (default ' +
          '"#000000").',
      },
      ROTATION,
    ],
    examples: [
      {
        type: "text",
        data: {
          x: -60,
          y: -120,
          content: "Draw something below",
          options: { fontSize: 20 },
        },
      },
      {
        type: "text",
        data: {
          x: 0,
          y: 0,
          content: "Line one\nLine two",
          options: { fontSize: 16, color: "#135aa0" },
        },
      },
    ],
    tips: [
      "The text sizes itself and never wraps: its width is about 0.55 × " +
        "fontSize per character, its height about fontSize per line plus " +
        "0.25 × fontSize. Its bounds (get_board) add 10 units of padding left " +
        "and right and 5 above and below.",
      "To centre a text on a point, set x ≈ centreX - width / 2; the bounds " +
        "that add_items returns give the measured size, so a second " +
        "update_items can fine-tune it.",
      "To change what a text says later, update_items with " +
        '{ id, data: { content: "…" } }.',
    ],
  },
  sticky: {
    summary: "Sticky note: a coloured box whose text wraps to fit it.",
    drawsItems: true,
    fields: [
      ...corners("corner"),
      {
        name: "content",
        type: "string",
        required: true,
        meaning: 'The note\'s text, up to 100,000 characters ("" for empty).',
      },
      {
        name: "fontSize",
        type: "number",
        required: true,
        meaning: "1 to 1000 (the tool uses 16).",
      },
      {
        name: "backgroundColor",
        type: "string",
        required: false,
        meaning:
          'Paper colour (default "#ffe084"; the palette also has "#ffc2d1", ' +
          '"#b8f2c9", "#a9d5ff", "#ffd7a8", "#dccbff").',
      },
      {
        name: "color",
        type: "string",
        required: false,
        meaning: 'Text colour (default "#1f2933").',
      },
      ROTATION,
    ],
    examples: [
      {
        type: "sticky",
        data: {
          x1: -90,
          y1: -90,
          x2: 90,
          y2: 90,
          content: "Remember the milk",
          fontSize: 16,
        },
      },
    ],
    tips: [
      "The tool makes 180 × 180 notes. The text starts at the top-left with " +
        "12 units of padding, wraps to the note's width (line height 1.3 × " +
        "fontSize) and is cut off at the bottom: make the note big enough.",
      "Notes have rounded corners and a soft shadow.",
    ],
  },
  picture: {
    summary: "Image stretched over a box, from a data: URL.",
    drawsItems: true,
    fields: [
      ...corners("corner"),
      {
        name: "src",
        type: "string or null",
        required: true,
        meaning:
          'The image: a base64 "data:image/png;base64,…" URL (PNG, JPEG, ' +
          "GIF or WebP only). Remote http(s) URLs and SVG are not loaded and " +
          "show as a placeholder. Up to about 20 MB and 16,384 pixels a side.",
      },
      ROTATION,
    ],
    examples: [
      {
        type: "picture",
        data: {
          x1: 0,
          y1: 0,
          x2: 120,
          y2: 80,
          // A 1 × 1 light-blue PNG, stretched.
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPov/sfAARqAmwn9mIgAAAAAElFTkSuQmCC",
        },
      },
    ],
    tips: [
      "The image fills the box: keep its aspect ratio yourself.",
      "For drawings, prefer the shape, pen and text tools: they stay editable.",
    ],
  },
  pointer: {
    summary: "Selects and moves items. Draws nothing.",
    drawsItems: false,
    fields: [],
    examples: [],
    tips: ["Use update_items to move or change items instead."],
  },
  move: {
    summary: "Pans the view. Draws nothing.",
    drawsItems: false,
    fields: [],
    examples: [],
    tips: ["Use center_view to show an area to the user."],
  },
  eraser: {
    summary: "Removes the items the user rubs over. Draws nothing.",
    drawsItems: false,
    fields: [],
    examples: [],
    tips: ["Use remove_items to delete items by id."],
  },
  clear: {
    summary: "Removes every item (after a confirmation). Draws nothing.",
    drawsItems: false,
    fields: [],
    examples: [],
    tips: ["Use remove_items with the ids from get_board instead."],
  },
};

/** What `describe_tool` says about a tool it has no notes for. */
export const genericToolDoc = (
  name: string,
  example: unknown | null
): ToolDoc => ({
  summary: `Custom tool "${name}" registered by the page.`,
  drawsItems: true,
  fields: [
    {
      name: "(unknown)",
      type: "object",
      required: true,
      meaning:
        "This tool's data is not documented here. Its own validator checks " +
        "what add_items sends and its message says what is wrong.",
    },
    ROTATION,
  ],
  examples: example ? [example] : [],
  tips: [
    example
      ? "The example is an item of this type already on the board: copy " +
        "its shape."
      : "Look for items of this type with get_board (includeData: true) to " +
        "see the shape of their data.",
    "Most tools use either x1/y1/x2/y2 (a box or a segment) or x/y, plus " +
      "an options object.",
  ],
});
