import { test } from "node:test";
import assert from "node:assert/strict";
import { arrangeOrder } from "../src/lib/arrange.ts";

const ORDER = ["a", "b", "c", "d", "e"];

test("front and back keep the moved items in their own order", () => {
  assert.deepEqual(arrangeOrder(ORDER, ["d", "b"], "front"), [
    "a",
    "c",
    "e",
    "b",
    "d",
  ]);
  assert.deepEqual(arrangeOrder(ORDER, ["d", "b"], "back"), [
    "b",
    "d",
    "a",
    "c",
    "e",
  ]);
});

test("forward moves each item over the next one that is not moved", () => {
  assert.deepEqual(arrangeOrder(ORDER, ["a", "c"], "forward"), [
    "b",
    "a",
    "d",
    "c",
    "e",
  ]);
  // Adjacent items move as a block.
  assert.deepEqual(arrangeOrder(ORDER, ["b", "c"], "forward"), [
    "a",
    "d",
    "b",
    "c",
    "e",
  ]);
});

test("backward moves each item under the previous one that is not moved", () => {
  assert.deepEqual(arrangeOrder(ORDER, ["c", "e"], "backward"), [
    "a",
    "c",
    "b",
    "e",
    "d",
  ]);
});

test("items against the front or back stay there, the others close up", () => {
  assert.deepEqual(arrangeOrder(ORDER, ["c", "e"], "forward"), [
    "a",
    "b",
    "d",
    "c",
    "e",
  ]);
  assert.deepEqual(arrangeOrder(ORDER, ["d", "e"], "front"), ORDER);
  assert.deepEqual(arrangeOrder(ORDER, ["a", "b"], "backward"), ORDER);
});
