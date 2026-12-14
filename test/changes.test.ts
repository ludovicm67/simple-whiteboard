import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detachItem,
  diffSnapshots,
  movedIds,
  placeAfterPredecessors,
  reconcileOrder,
  revertFields,
  sameItem,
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

test("revertFields takes back only the fields still as the change left them", () => {
  // Moved from x 1 to 2; someone typed meanwhile, and moved y.
  const patch = revertFields(
    { x: 2, y: 9, content: "typed" },
    { x: 1, y: 0, content: "" },
    { x: 2, y: 5, content: "" }
  );
  assert.deepEqual(patch, { x: 1 });
  // Nothing left to take back.
  assert.equal(revertFields({ x: 3 }, { x: 1 }, { x: 2 }), null);
  // A field the change added goes, as `undefined`; objects come back as copies.
  const options = { color: "red" };
  const back = revertFields(
    { rotation: 90, options: { color: "blue" } },
    { options },
    { rotation: 90, options: { color: "blue" } }
  )!;
  assert.deepEqual(back, { rotation: undefined, options: { color: "red" } });
  assert.notEqual(back.options, options);
});

test("sameItem compares field by field, and detachItem shares strings only", () => {
  const src = "data:image/png;base64,AAAA";
  const a = { id: "p", type: "picture", data: { x: 1, src, path: [{ x: 0 }] } };
  const copy = detachItem(a);
  assert.ok(sameItem(a, copy));
  assert.notEqual(copy.data.path, a.data.path);
  assert.equal(copy.data.src, src);
  assert.ok(!sameItem(a, { ...a, data: { ...a.data, x: 2 } }));
  assert.ok(!sameItem(a, { ...a, type: "other" }));
  assert.ok(!sameItem(a, null));
  assert.ok(sameItem(null, null));
});
