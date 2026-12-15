import { test } from "node:test";
import assert from "node:assert/strict";
import {
  closestPiece,
  curvePieces,
  endTangentFrom,
  flattenCurve,
  pieceAt,
} from "../src/lib/curve.ts";

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  assert.ok(
    Math.hypot(a.x - b.x, a.y - b.y) < 1e-9,
    `${a.x},${a.y} vs ${b.x},${b.y}`
  );

test("two points stay a straight segment", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 10, y: 5 },
  ];
  assert.deepEqual(flattenCurve(points), points);
  assert.notEqual(flattenCurve(points)[0], points[0]);
});

test("the curve goes through every point, in order", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 50, y: -40 },
    { x: 100, y: 0 },
    { x: 150, y: 30 },
  ];
  const pieces = curvePieces(points);
  assert.equal(pieces.length, 3);
  pieces.forEach((piece, i) => {
    near(pieceAt(piece, 0), points[i]);
    near(pieceAt(piece, 1), points[i + 1]);
  });
  const flat = flattenCurve(points);
  assert.equal(flat.length, 1 + 3 * 16);
  near(flat[0], points[0]);
  near(flat[16], points[1]);
  near(flat[32], points[2]);
  near(flat[48], points[3]);
});

test("a bend in the middle bows the curve to its side only", () => {
  const flat = flattenCurve([
    { x: 0, y: 0 },
    { x: 50, y: -40 },
    { x: 100, y: 0 },
  ]);
  assert.ok(flat.every(({ y }) => y <= 1e-9));
  assert.equal(Math.min(...flat.map(({ y }) => y)), -40);
});

test("the closest piece is found with a point on the curve", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 50, y: -40 },
    { x: 100, y: 0 },
  ];
  const near1 = closestPiece(points, { x: 20, y: -20 });
  assert.equal(near1.index, 0);
  const on = pieceAt(curvePieces(points)[1], 0.7);
  const far = closestPiece(points, { x: on.x + 3, y: on.y });
  assert.equal(far.index, 1);
  assert.ok(far.distance <= 3);
  const onBend = closestPiece(points, { x: 50, y: -40 });
  assert.ok(onBend.distance < 1e-9);
});

test("the closest point is right under a point on a straight line", () => {
  const { point, distance } = closestPiece(
    [
      { x: -150, y: 0 },
      { x: 150, y: 0 },
    ],
    { x: -75, y: 4 }
  );
  near(point, { x: -75, y: 0 });
  assert.equal(distance, 4);
});

test("an arrowhead follows the end of the curve", () => {
  const straight = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];
  const from = endTangentFrom(straight);
  assert.equal(from.y, 0);
  assert.ok(from.x < 100);

  const bent = endTangentFrom([
    { x: 0, y: 0 },
    { x: 100, y: -100 },
    { x: 100, y: 0 },
  ]);
  // The end comes down from the bend above it, not along the chord.
  assert.ok(bent.y < 0);
  assert.ok(Math.abs(bent.x - 100) < Math.abs(bent.y));
});
