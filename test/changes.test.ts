import { test } from "node:test";
import assert from "node:assert/strict";
import {
  diffSnapshots,
  movedIds,
  placeAfterPredecessors,
  reconcileOrder,
} from "../src/lib/changes.ts";

const snapshot = (items: Record<string, string>, order = Object.keys(items)) => ({
  items: new Map(Object.entries(items)),
  order,
});

test("movedIds reports only the item that moved", () => {
  assert.deepEqual(movedIds(["a", "b", "c", "d"], ["a", "b", "c", "d"]), []);
  // Bringing "a" to the front moves "a", not the three it jumped over.
  assert.deepEqual(movedIds(["a", "b", "c", "d"], ["b", "c", "d", "a"]), ["a"]);
  // Sending "d" to the back.
  assert.deepEqual(movedIds(["a", "b", "c", "d"], ["d", "a", "b", "c"]), ["d"]);
  // Ids present on one side only are ignored.
  assert.deepEqual(movedIds(["a", "x", "b"], ["b", "a", "y"]).length, 1);
});

test("diffSnapshots lists additions, removals and updates", () => {
  const change = diffSnapshots(
    snapshot({ a: "A1", b: "B1", c: "C1" }),
    snapshot({ a: "A2", c: "C1", d: "D1" })
  )!;
  assert.deepEqual(
    [...change.items].sort((x, y) => x.id.localeCompare(y.id)),
    [
      { id: "a", before: "A1", after: "A2" },
      { id: "b", before: "B1", after: null },
      { id: "d", before: null, after: "D1" },
    ]
  );
  // Additions and removals keep both orders, to put items back in place.
  assert.deepEqual(change.orderBefore, ["a", "b", "c"]);
  assert.deepEqual(change.orderAfter, ["a", "c", "d"]);
});

test("diffSnapshots skips the orders for plain updates, and returns null for no change", () => {
  const change = diffSnapshots(snapshot({ a: "A1" }), snapshot({ a: "A2" }))!;
  assert.deepEqual(change.orderBefore, []);
  assert.equal(diffSnapshots(snapshot({ a: "A1" }), snapshot({ a: "A1" })), null);
});

test("diffSnapshots records a reorder as a move", () => {
  const change = diffSnapshots(
    snapshot({ a: "A", b: "B", c: "C" }),
    snapshot({ a: "A", b: "B", c: "C" }, ["b", "c", "a"])
  )!;
  assert.deepEqual(change.items, []);
  assert.deepEqual(change.moved, ["a"]);
});

test("placeAfterPredecessors re-inserts an item after its old neighbour", () => {
  // "b" was between "a" and "c"; someone added "x" on top since.
  assert.deepEqual(
    placeAfterPredecessors(["a", "c", "x"], ["b"], ["a", "b", "c"]),
    ["a", "b", "c", "x"]
  );
  // Its predecessor is gone too: fall back to the next earlier one.
  assert.deepEqual(
    placeAfterPredecessors(["c", "x"], ["b"], ["a", "b", "c"]),
    ["b", "c", "x"]
  );
});

test("placeAfterPredecessors moves an item back without touching the others", () => {
  // "a" had been brought to the front; meanwhile "x" was added.
  assert.deepEqual(
    placeAfterPredecessors(["b", "c", "x", "a"], ["a"], ["a", "b", "c"]),
    ["a", "b", "c", "x"]
  );
});

test("placeAfterPredecessors places several items in reference order", () => {
  assert.deepEqual(
    placeAfterPredecessors(["x"], ["c", "a", "b"], ["a", "b", "c"]),
    ["a", "b", "c", "x"]
  );
  // Unknown to the reference: on top.
  assert.deepEqual(placeAfterPredecessors(["a"], ["z"], ["a"]), ["a", "z"]);
});

test("reconcileOrder follows the board and keeps known missing items", () => {
  const known = new Set(["a", "b", "c", "r"]);
  // "n" is new and unknown (uncommitted); "b" was erased but not committed yet;
  // "r" arrived from a peer and is already known.
  assert.deepEqual(
    reconcileOrder(["a", "b", "c"], ["a", "c", "n", "r"], known),
    ["a", "b", "c", "r"]
  );
});
