import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assignLayers,
  edgePath,
  layoutDiagram,
  outlinePoint,
} from "../src/demo/diagramLayout.ts";

const node = (id: string) => ({ id, width: 100, height: 50 });

test("layers follow the longest path, and cycles do not loop", () => {
  const layers = assignLayers(
    ["a", "b", "c", "d"],
    [
      { from: "a", to: "b" },
      { from: "b", to: "c" },
      { from: "a", to: "c" },
      { from: "c", to: "a" }, // closes a cycle: left out
      { from: "d", to: "d" }, // to itself: ignored
      { from: "a", to: "zz" }, // unknown: ignored
    ]
  );
  assert.deepEqual(Object.fromEntries(layers), { a: 0, b: 1, c: 2, d: 0 });
});

test("left to right: layers are columns, centred across", () => {
  const { nodes, width, height } = layoutDiagram(
    [node("a"), node("b"), node("c")],
    [
      { from: "a", to: "b" },
      { from: "a", to: "c" },
    ],
    { direction: "LR", layerGap: 100, nodeGap: 20 }
  );
  assert.deepEqual(
    nodes.map((n) => [n.id, n.layer, n.x, n.y]),
    [
      ["a", 0, 0, 35],
      ["b", 1, 200, 0],
      ["c", 1, 200, 70],
    ]
  );
  assert.equal(width, 300);
  assert.equal(height, 120);
});

test("top to bottom swaps the axes", () => {
  const { nodes, width, height } = layoutDiagram(
    [node("a"), node("b")],
    [{ from: "a", to: "b" }],
    { direction: "TB", layerGap: 80 }
  );
  assert.deepEqual(
    nodes.map((n) => [n.x, n.y]),
    [
      [0, 0],
      [0, 130],
    ]
  );
  assert.equal(width, 100);
  assert.equal(height, 180);
});

test("an edge that skips a layer gets a waypoint beside the node there", () => {
  const { nodes, routes } = layoutDiagram(
    [node("a"), node("b"), node("c")],
    [
      { from: "a", to: "b" },
      { from: "b", to: "c" },
      { from: "a", to: "c" },
    ],
    { direction: "LR", layerGap: 100, nodeGap: 20 }
  );
  assert.deepEqual(routes[0], []);
  assert.equal(routes[2].length, 1);
  const b = nodes[1];
  const waypoint = routes[2][0];
  // In b's column, but clear of b's box.
  assert.equal(waypoint.x, b.x + b.width / 2);
  assert.ok(waypoint.y < b.y || waypoint.y > b.y + b.height);
});

test("arrows meet the outlines of boxes and circles", () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };
  assert.deepEqual(outlinePoint(box, "box", { x: 200, y: 25 }), {
    x: 100,
    y: 25,
  });
  assert.deepEqual(outlinePoint(box, "box", { x: 50, y: -100 }), {
    x: 50,
    y: 0,
  });
  const circle = { x: 0, y: 0, width: 50, height: 50 };
  assert.deepEqual(outlinePoint(circle, "circle", { x: 25, y: 200 }), {
    x: 25,
    y: 50,
  });
  const path = edgePath(
    box,
    "box",
    { x: 300, y: 0, width: 100, height: 50 },
    "box"
  );
  assert.deepEqual(path, [
    { x: 106, y: 25 },
    { x: 294, y: 25 },
  ]);
});
