import { test } from "node:test";
import assert from "node:assert/strict";
import type { Drawable } from "roughjs/bin/core";
import {
  drawRough,
  fillOptions,
  MAX_FILL_LINES,
  strokeInside,
  themeColor,
} from "../src/lib/canvas.ts";
import type { DrawingContext } from "../src/lib/types.ts";

/** A drawing context that keeps what Rough.js is asked to draw. */
const recordingContext = (color?: (color: string) => string) => {
  const drawn: Drawable[] = [];
  const context = {
    color,
    roughCanvas: { draw: (drawable: Drawable) => drawn.push(drawable) },
  } as unknown as DrawingContext;
  return { context, drawn };
};

const drawable = (options: Record<string, unknown>) =>
  ({ shape: "line", sets: [], options } as unknown as Drawable);

test("fill options start from the defaults, then the item's own", () => {
  assert.deepEqual(fillOptions({}, 100, 50), { hachureGap: 6, fillWeight: 1 });
  assert.deepEqual(fillOptions({ hachureGap: 10, fill: "#f00" }, 100, 50), {
    hachureGap: 10,
    fillWeight: 1,
    fill: "#f00",
  });
});

test("a big shape is filled with at most MAX_FILL_LINES lines", () => {
  for (const gap of [0.01, 1, 6, -1, 0]) {
    const options = fillOptions({ hachureGap: gap }, 2_000_000, 3_000_000);
    assert.ok(
      3_000_000 / options.hachureGap <= MAX_FILL_LINES,
      `gap ${gap} gives ${options.hachureGap}`
    );
  }
  // Negative widths (flipped shapes) count too.
  assert.ok(
    fillOptions({ hachureGap: 1 }, -500_000, 10).hachureGap >= 250,
    "flipped width"
  );
});

test("thick fill lines and cross-hatches count against MAX_FILL_LINES", () => {
  // Fill lines one unit thick, for each style and weight.
  const cost = (options: Parameters<typeof fillOptions>[0]) => {
    const filled = fillOptions(options, 1_000_000, 1_000_000);
    const weight =
      filled.fillWeight < 0
        ? (options.strokeWidth ?? 1) / 2
        : filled.fillWeight;
    const passes = filled.fillStyle === "cross-hatch" ? 2 : 1;
    return (1_000_000 / filled.hachureGap) * Math.max(1, weight) * passes;
  };
  for (const options of [
    { fillWeight: 10 },
    { fillWeight: 10, fillStyle: "cross-hatch" },
    { fillWeight: -1, strokeWidth: 100, fillStyle: "cross-hatch" },
    { hachureGap: 0.5, fillStyle: "cross-hatch" },
  ]) {
    assert.ok(cost(options) <= MAX_FILL_LINES + 1e-6, JSON.stringify(options));
  }
});

test("fill lines never overlap", () => {
  assert.equal(
    fillOptions({ hachureGap: 1, fillWeight: 8 }, 10, 10).hachureGap,
    8
  );
  assert.equal(
    fillOptions({ hachureGap: 1, fillWeight: -1, strokeWidth: 20 }, 10, 10)
      .hachureGap,
    10
  );
});

test("a zero or negative gap does not depend on the stroke width", () => {
  assert.equal(fillOptions({ hachureGap: -1 }, 100, 100).hachureGap, 6);
  assert.equal(fillOptions({ hachureGap: 0 }, 100, 100).hachureGap, 6);
});

test("fill styles whose cost grows with the area are drawn as hachure", () => {
  for (const style of ["dots", "dashed", "zigzag", "zigzag-line", "anything"]) {
    assert.equal(
      fillOptions({ fillStyle: style }, 10, 10).fillStyle,
      "hachure"
    );
  }
  for (const style of ["hachure", "solid", "cross-hatch"]) {
    assert.equal(fillOptions({ fillStyle: style }, 10, 10).fillStyle, style);
  }
  assert.equal("fillStyle" in fillOptions({}, 10, 10), false);
});

test("options that would make Rough.js throw or stall are not drawn", () => {
  for (const color of [undefined, (c: string) => c]) {
    const { context, drawn } = recordingContext(color);
    drawRough(
      context,
      drawable({
        stroke: "#000000",
        strokeLineDash: "x",
        fillLineDash: [0.01, 0.01],
        fixedDecimalPlaceDigits: 101,
      })
    );
    const { options } = drawn[0];
    assert.equal(options.stroke, "#000000");
    assert.equal(options.strokeLineDash, undefined);
    assert.equal(options.fillLineDash, undefined);
    assert.equal(options.fixedDecimalPlaceDigits, undefined);
  }
});

test("reasonable dash patterns and precision are drawn", () => {
  const { context, drawn } = recordingContext();
  const options = {
    strokeLineDash: [8, 4],
    fillLineDash: [2, 2],
    fixedDecimalPlaceDigits: 2,
  };
  drawRough(context, drawable(options));
  assert.deepEqual(
    {
      strokeLineDash: drawn[0].options.strokeLineDash,
      fillLineDash: drawn[0].options.fillLineDash,
      fixedDecimalPlaceDigits: drawn[0].options.fixedDecimalPlaceDigits,
    },
    options
  );
});

test("a missing colour is drawn as it is in the dark theme", () => {
  const { context } = recordingContext(() => "#ffffff");
  assert.equal(themeColor(context, undefined as unknown as string), undefined);
  assert.equal(themeColor(context, "#000000"), "#ffffff");
});

test("a stroke stays inside a box too small for it, and still shows", () => {
  // Room enough: the stroke as it is.
  assert.equal(strokeInside(4, 100), 4);
  // Half of the smallest side: the stroke fills the box, solid.
  assert.equal(strokeInside(30, 4), 2);
  assert.equal(strokeInside(30, 40), 20);
  // A flat box still gets a hairline, no wider than the stroke.
  assert.equal(strokeInside(30, 0), 1);
  assert.equal(strokeInside(0.5, 0), 0.5);
  assert.equal(strokeInside(0, 10), 0);
});
