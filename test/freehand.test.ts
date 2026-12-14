import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_OUTLINE_CROSSINGS,
  MAX_OUTLINE_POINTS,
  fillableStroke,
  inkRadius,
  mostEdgesAcross,
} from "../src/lib/freehand.ts";
import getStroke from "perfect-freehand";
import { pointsBounds } from "../src/lib/geometry.ts";
import {
  MAX_POINTS,
  MAX_STROKE_CROSSINGS,
  object,
  strokePath,
  validate,
} from "../src/lib/validate.ts";

const STROKE = fillableStroke(
  object({ path: strokePath, options: object({}) })
);

const zigzag = (count: number, amplitude: number) =>
  Array.from({ length: count }, (_, i) => ({
    x: i,
    y: i % 2 ? amplitude : -amplitude,
  }));

test("edges across a line are counted exactly, at any scale", () => {
  assert.equal(mostEdgesAcross([], 1), 0);
  // A square: each horizontal line through it crosses its two sides.
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.equal(mostEdgesAcross(square, 1), 2);
  assert.equal(mostEdgesAcross(square, 0), 2);
  // Edges that only touch at a corner do not count twice.
  const bowtie = [
    [0, 0],
    [1, 1],
    [2, 0],
    [3, 1],
    [4, 0],
  ];
  assert.equal(mostEdgesAcross(bowtie, 1), 4);
  // A tiny zigzag still counts every edge, however small.
  const tiny = Array.from({ length: 1000 }, (_, i) => [
    i * 1e-3,
    i % 2 ? 1e-3 : 0,
  ]);
  assert.equal(mostEdgesAcross(tiny, 1), 1000);
});

test("a freehand stroke may not fill an outline that freezes the board", () => {
  const options = { size: 16, smoothing: 0.5, thinning: 0.5, streamline: 0.5 };
  // Real strokes: a spiral, and shading back and forth 300 times.
  const spiral = Array.from({ length: 20000 }, (_, i) => ({
    x: Math.cos(i / 50) * (10 + i / 20),
    y: Math.sin(i / 50) * (10 + i / 20),
  }));
  assert.equal(validate({ path: spiral, options }, STROKE), null);
  const shading = [];
  for (let row = 0; row < 300; row++) {
    for (let k = 0; k <= 150; k++) {
      shading.push({ x: row % 2 ? 300 - 2 * k : 2 * k, y: row * 3 });
    }
  }
  assert.equal(validate({ path: shading, options }, STROKE), null);
  // The widest zigzag the points check lets through still fills fine.
  for (const size of [4, 500]) {
    const path = zigzag(MAX_STROKE_CROSSINGS + 1, 400);
    const sharp = { size, smoothing: 0, thinning: 0, streamline: 0 };
    assert.equal(validate({ path, options: sharp }, STROKE), null);
  }
  // Points that zigzag within 2 units cross none of the points check's lines,
  // but each sharp turn adds a round cap to the outline.
  for (const [count, size] of [
    [5000, 50],
    [20000, 0.5],
  ]) {
    const path = Array.from({ length: count }, (_, i) => ({
      x: i * 0.001,
      y: i % 2 ? 1.9 : 0,
    }));
    assert.equal(validate(path, strokePath), null);
    const sharp = { size, smoothing: 0, thinning: 0, streamline: 0 };
    // Too many crossings, or (for the finest one) too many points at all.
    assert.match(
      validate({ path, options: sharp }, STROKE)!,
      new RegExp(
        `crosses a line more than ${MAX_OUTLINE_CROSSINGS} times|` +
          `over ${MAX_OUTLINE_POINTS} points`
      )
    );
  }
  // The data check still runs first.
  assert.match(validate({ path: [], options }, STROKE)!, /at least 1/);
  assert.match(validate(null, STROKE)!, /must be an object/);
});

test("an outline of millions of points is refused before it is sorted", () => {
  // A diagonal zigzag, finer than the crossings checks can see: a round cap
  // at each of its 100,000 turns.
  const path = Array.from({ length: MAX_POINTS }, (_, i) => ({
    x: i * 0.001,
    y: i * 0.001 + (i % 2) * 0.01,
  }));
  const options = { size: 0.01, smoothing: 0, thinning: 0, streamline: 0 };
  assert.match(
    validate({ path, options }, STROKE)!,
    new RegExp(`over ${MAX_OUTLINE_POINTS} points`)
  );
  // A real stroke of as many points stays well within it.
  const spiral = Array.from({ length: MAX_POINTS }, (_, i) => ({
    x: Math.cos(i / 50) * (10 + i / 20),
    y: Math.sin(i / 50) * (10 + i / 20),
  }));
  const pen = { size: 16, smoothing: 0.5, thinning: 0.5, streamline: 0.5 };
  assert.equal(validate({ path: spiral, options: pen }, STROKE), null);
});

test("the outline limit follows the points limit", () => {
  assert.equal(MAX_OUTLINE_CROSSINGS, 4 * MAX_STROKE_CROSSINGS);
});

test("the ink of a stroke stays within its ink radius of the points", () => {
  // A slow start, a fast middle and a sharp turn: every pressure the
  // simulation gives.
  const path = [
    ...Array.from({ length: 20 }, (_, i) => ({ x: i * 0.5, y: 0 })),
    ...Array.from({ length: 10 }, (_, i) => ({ x: 10 + i * 30, y: i * 5 })),
    { x: 300, y: 200 },
    { x: 0, y: 220 },
  ];
  const cases = [
    {},
    { size: 6 },
    { size: 40, thinning: 0 },
    { size: 20, thinning: -1 },
    { size: 20, thinning: 1, smoothing: 1, streamline: 0 },
  ];
  for (const options of cases) {
    const ink = pointsBounds(
      getStroke(path, options).map(([x, y]) => ({ x, y }))
    );
    const points = pointsBounds(path);
    const radius = inkRadius(options);
    const label = JSON.stringify(options);
    assert.ok(ink.x >= points.x - radius - 1e-6, label);
    assert.ok(ink.y >= points.y - radius - 1e-6, label);
    assert.ok(ink.x + ink.width <= points.x + points.width + radius + 1e-6, label);
    assert.ok(ink.y + ink.height <= points.y + points.height + radius + 1e-6, label);
    // And not much wider than needed: a fast stroke is thinner.
    assert.ok(ink.x <= points.x - radius / 3, label);
  }
});
