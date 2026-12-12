import { test } from "node:test";
import assert from "node:assert/strict";
import {
  angleFrom,
  normalizeDegrees,
  resizeRotatedBox,
  rotatedBounds,
  rotatedCorners,
  rotatePoint,
  snapDegrees,
  toLocalPoint,
} from "../src/lib/rotation.ts";

const close = (actual: number, expected: number) =>
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${actual} is not close to ${expected}`
  );

const closePoint = (
  actual: { x: number; y: number },
  expected: { x: number; y: number }
) => {
  close(actual.x, expected.x);
  close(actual.y, expected.y);
};

test("normalizeDegrees brings any angle into [0, 360)", () => {
  assert.equal(normalizeDegrees(0), 0);
  assert.equal(normalizeDegrees(360), 0);
  assert.equal(normalizeDegrees(-90), 270);
  assert.equal(normalizeDegrees(450), 90);
  assert.equal(Object.is(normalizeDegrees(-0), 0), true);
});

test("rotatePoint turns clockwise on screen (y points down)", () => {
  closePoint(rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90), { x: 0, y: 10 });
  closePoint(rotatePoint({ x: 2, y: 1 }, { x: 1, y: 1 }, 180), { x: 0, y: 1 });
});

test("toLocalPoint undoes the rotation around the box centre", () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };
  // The right end of the box, rotated by 90°, sits below its centre.
  closePoint(toLocalPoint({ x: 50, y: 75 }, box, 90), { x: 100, y: 25 });
});

test("rotatedBounds is the box around the rotated corners", () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };
  assert.deepEqual(rotatedBounds(box, 0), box);
  const bounds = rotatedBounds(box, 90);
  close(bounds.x, 25);
  close(bounds.y, -25);
  close(bounds.width, 50);
  close(bounds.height, 100);
  assert.equal(rotatedCorners(box, 45).length, 4);
});

test("angleFrom and snapDegrees", () => {
  close(angleFrom({ x: 0, y: 0 }, { x: 0, y: 10 }), 90);
  close(angleFrom({ x: 0, y: 0 }, { x: -10, y: 0 }), 180);
  assert.equal(snapDegrees(52, 15), 45);
  assert.equal(snapDegrees(53, 15), 60);
});

test("resizeRotatedBox keeps the side that did not move in place", () => {
  const start = { x: 0, y: 0, width: 100, height: 50 };
  // Rotated by 90°: grow it by 40 to the right of its own frame.
  const resized = { x: 0, y: 0, width: 140, height: 50 };
  const box = resizeRotatedBox(start, resized, 90);
  assert.equal(box.width, 140);
  assert.equal(box.height, 50);
  // Its left side (top on screen) did not move.
  const before = rotatedCorners(start, 90);
  const after = rotatedCorners(box, 90);
  closePoint(after[0], before[0]);
  closePoint(after[3], before[3]);
});
