import { test } from "node:test";
import assert from "node:assert/strict";
import { fillOptions, MAX_FILL_LINES } from "../src/lib/canvas.ts";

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
