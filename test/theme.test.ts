import { test } from "node:test";
import assert from "node:assert/strict";
import { isDarkColor, parseColor, toDarkColor } from "../src/lib/theme.ts";
import { NOTE_COLORS } from "../src/lib/palette.ts";

const lightness = (hex: string): number => {
  const [r, g, b] = parseColor(hex)!;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};

test("reads hex and rgb() colours", () => {
  assert.deepEqual(parseColor("#fff"), [1, 1, 1, 1]);
  assert.deepEqual(parseColor("#00000080")?.slice(0, 3), [0, 0, 0]);
  assert.ok(Math.abs(parseColor("#00000080")![3] - 128 / 255) < 1e-9);
  assert.deepEqual(parseColor("rgb(255, 0, 0)"), [1, 0, 0, 1]);
  assert.deepEqual(parseColor("rgba(0 0 255 / 50%)"), [0, 0, 1, 0.5]);
  assert.equal(parseColor("transparent"), null);
  assert.equal(parseColor("red; background: url(x)"), null);
});

test("turns black ink light and white paper dark", () => {
  assert.equal(toDarkColor("#000000"), "#ededed");
  assert.equal(toDarkColor("black"), "#ededed");
  assert.equal(toDarkColor("#ffffff"), "#121212");
});

test("keeps a colour's hue while flipping its lightness", () => {
  const red = parseColor(toDarkColor("#ff1a40"))!;
  // Still red: red is the strongest channel.
  assert.ok(red[0] > red[1] && red[0] > red[2]);
  // A dark blue becomes a lighter blue.
  const blue = toDarkColor("#135aa0");
  const [r, g, b] = parseColor(blue)!;
  assert.ok(b > r && b > g);
  assert.ok(lightness(blue) > lightness("#135aa0"));
  // A light pastel becomes a darker one.
  assert.ok(lightness(toDarkColor("#9bff8c")) < lightness("#9bff8c"));
});

test("keeps transparency, and leaves unknown colours alone", () => {
  assert.match(toDarkColor("rgba(0, 0, 0, 0.5)"), /^#ededed80$/);
  assert.equal(toDarkColor("transparent"), "transparent");
  assert.equal(toDarkColor("hsl(0 100% 50%)"), "hsl(0 100% 50%)");
});

test("leaves a missing colour as it is", () => {
  for (const color of [undefined, null, 0]) {
    assert.equal(toDarkColor(color as unknown as string), color);
  }
});

test("tells the papers that need light text from those that need dark text", () => {
  for (const paper of NOTE_COLORS) {
    assert.equal(isDarkColor(paper), false, paper);
  }
  for (const paper of ["#000000", "#1e3a8a", "#7f1d1d", "rgb(40, 40, 40)"]) {
    assert.equal(isDarkColor(paper), true, paper);
  }
  assert.equal(isDarkColor("#ffffff"), false);
  // Either side of mid grey, where both read about as well.
  assert.equal(isDarkColor("#999999"), false);
  assert.equal(isDarkColor("#666666"), true);
  // A colour it cannot read keeps the default text.
  assert.equal(isDarkColor("hsl(0 0% 0%)"), false);
});
