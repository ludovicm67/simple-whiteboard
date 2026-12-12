import { test } from "node:test";
import assert from "node:assert/strict";
import { colorName } from "../src/lib/palette.ts";

test("palette colours are named in the board's language", () => {
  const t = (key: string) => `[${key}]`;
  assert.equal(colorName("#FF1A40", t), "[color-red]");
  assert.equal(colorName("transparent", t), "[color-none]");
  // Anything else is named by its value.
  assert.equal(colorName("#123456", t), "#123456");
});
