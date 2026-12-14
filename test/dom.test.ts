import { test } from "node:test";
import assert from "node:assert/strict";
import { clientToElement } from "../src/lib/dom.ts";

/** An element of a given own size, shown at a given box on the page. */
const element = (
  clientWidth: number,
  clientHeight: number,
  rect: { left: number; top: number; width: number; height: number }
) =>
  ({
    clientWidth,
    clientHeight,
    getBoundingClientRect: () => rect,
  } as unknown as Element);

test("clientToElement measures from the element's top-left corner", () => {
  const el = element(800, 600, { left: 10, top: 20, width: 800, height: 600 });
  assert.deepEqual(clientToElement(el, 110, 70), { x: 100, y: 50 });
});

test("clientToElement scales back a box shown smaller or bigger", () => {
  // Under `transform: scale(0.5)`, the element shows at half its size.
  const half = element(800, 600, { left: 0, top: 0, width: 400, height: 300 });
  assert.deepEqual(clientToElement(half, 100, 30), { x: 200, y: 60 });
  const double = element(800, 600, {
    left: 0,
    top: 0,
    width: 1600,
    height: 1200,
  });
  assert.deepEqual(clientToElement(double, 100, 30), { x: 50, y: 15 });
});

test("clientToElement stays a number for an element shown with no size", () => {
  const hidden = element(0, 0, { left: 0, top: 0, width: 0, height: 0 });
  assert.deepEqual(clientToElement(hidden, 10, 10), { x: 0, y: 0 });
});
