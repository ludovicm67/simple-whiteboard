import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boxFromPoints,
  boxHandleAt,
  boxHandleCursor,
  boxHandles,
  clipToWorld,
  containsBox,
  fitPointsToBox,
  mapBox,
  mapPoint,
  moveWithinWorld,
  resizeBox,
  turnsWithinWorld,
  unionBox,
} from "../src/lib/selectionBox.ts";
import { MAX_COORDINATE as MAX } from "../src/lib/validate.ts";

const BOX = { x: 0, y: 0, width: 100, height: 50 };

test("lists the eight handles, corners first", () => {
  const handles = boxHandles(BOX);
  assert.deepEqual(
    handles.map(({ handle }) => handle),
    ["nw", "ne", "se", "sw", "n", "e", "s", "w"]
  );
  assert.deepEqual(handles.find((h) => h.handle === "e"), {
    handle: "e",
    x: 100,
    y: 25,
  });
});

test("finds the corner, then the edge under the pointer", () => {
  assert.equal(boxHandleAt(BOX, 1, 2, 10, 4), "nw");
  assert.equal(boxHandleAt(BOX, 103, 52, 10, 4), "se");
  // Anywhere along a side, not only at its middle.
  assert.equal(boxHandleAt(BOX, 20, -3, 10, 4), "n");
  assert.equal(boxHandleAt(BOX, 80, 51, 10, 4), "s");
  assert.equal(boxHandleAt(BOX, 102, 40, 10, 4), "e");
  assert.equal(boxHandleAt(BOX, -2, 30, 10, 4), "w");
  // Inside, or away from the box.
  assert.equal(boxHandleAt(BOX, 50, 25, 10, 4), null);
  assert.equal(boxHandleAt(BOX, 50, 70, 10, 4), null);
});

test("leaves the middle of a small box free, to move it by", () => {
  // A 16 px item, with its 4 px padding: 24 px handles would cover it all.
  const small = { x: 0, y: 0, width: 24, height: 24 };
  assert.equal(boxHandleAt(small, 12, 12, 24, 6), null);
  assert.equal(boxHandleAt(small, 9, 15, 24, 6), null);
  assert.equal(boxHandleAt(small, 1, 1, 24, 6), "nw");
  assert.equal(boxHandleAt(small, 23, 23, 24, 6), "se");
  assert.equal(boxHandleAt(small, 12, 1, 24, 6), "n");
  // Large boxes keep their full-size handles.
  assert.equal(boxHandleAt(BOX, 11, 11, 24, 6), "nw");
});

test("gives each handle the cursor of its direction", () => {
  assert.equal(boxHandleCursor("n"), "ns-resize");
  assert.equal(boxHandleCursor("w"), "ew-resize");
  assert.equal(boxHandleCursor("se"), "nwse-resize");
  assert.equal(boxHandleCursor("ne"), "nesw-resize");
  // On a turned box, the cursor turns with the handle.
  assert.equal(boxHandleCursor("n", 90), "ew-resize");
  assert.equal(boxHandleCursor("e", 45), "nwse-resize");
  assert.equal(boxHandleCursor("se", -45), "ew-resize");
});

test("moves the dragged sides and keeps the opposite ones", () => {
  assert.deepEqual(resizeBox(BOX, "se", 20, 10), {
    x: 0,
    y: 0,
    width: 120,
    height: 60,
  });
  assert.deepEqual(resizeBox(BOX, "nw", 10, 5), {
    x: 10,
    y: 5,
    width: 90,
    height: 45,
  });
  // An edge only moves its own side.
  assert.deepEqual(resizeBox(BOX, "e", 30, 40), {
    x: 0,
    y: 0,
    width: 130,
    height: 50,
  });
});

test("never shrinks below the minimum size, nor flips", () => {
  assert.deepEqual(resizeBox(BOX, "e", -500, 0, { minSize: 4 }), {
    x: 0,
    y: 0,
    width: 4,
    height: 50,
  });
  assert.deepEqual(resizeBox(BOX, "n", 0, 500, { minSize: 4 }), {
    x: 0,
    y: 46,
    width: 100,
    height: 4,
  });
});

test("keeps the proportions when asked", () => {
  // A corner follows the axis dragged the most.
  assert.deepEqual(resizeBox(BOX, "se", 100, 0, { keepAspect: true }), {
    x: 0,
    y: 0,
    width: 200,
    height: 100,
  });
  // Anchored on the opposite corner.
  assert.deepEqual(resizeBox(BOX, "nw", -100, 0, { keepAspect: true }), {
    x: -100,
    y: -50,
    width: 200,
    height: 100,
  });
  // An edge grows the other axis around the middle.
  assert.deepEqual(resizeBox(BOX, "e", 100, 0, { keepAspect: true }), {
    x: 0,
    y: -25,
    width: 200,
    height: 100,
  });
  // A flat box cannot keep proportions: resized freely.
  assert.deepEqual(
    resizeBox({ x: 0, y: 0, width: 100, height: 0 }, "se", 10, 10, {
      keepAspect: true,
    }),
    { x: 0, y: 0, width: 110, height: 10 }
  );
});

test("maps points between boxes", () => {
  assert.deepEqual(
    mapPoint({ x: 50, y: 25 }, BOX, { x: 10, y: 10, width: 200, height: 100 }),
    { x: 110, y: 60 }
  );
  // A flat box keeps the offset on its flat axis.
  assert.deepEqual(
    mapPoint(
      { x: 5, y: 0 },
      { x: 0, y: 0, width: 10, height: 0 },
      { x: 0, y: 3, width: 20, height: 7 }
    ),
    { x: 10, y: 3 }
  );
});

test("fits two corner points to a box, each on its own side", () => {
  const box = { x: 0, y: 0, width: 10, height: 20 };
  assert.deepEqual(fitPointsToBox({ x1: 1, y1: 1, x2: 5, y2: 5 }, box), {
    x1: 0,
    y1: 0,
    x2: 10,
    y2: 20,
  });
  assert.deepEqual(fitPointsToBox({ x1: 5, y1: 1, x2: 1, y2: 5 }, box), {
    x1: 10,
    y1: 0,
    x2: 0,
    y2: 20,
  });
});

test("mapBox scales a box along with the box it sits in", () => {
  const group = { x: 0, y: 0, width: 100, height: 100 };
  const grown = { x: 0, y: 0, width: 200, height: 50 };
  assert.deepEqual(mapBox({ x: 50, y: 20, width: 50, height: 40 }, group, grown), {
    x: 100,
    y: 10,
    width: 100,
    height: 20,
  });
  // Flipped: the box stays a proper box.
  const flipped = { x: 100, y: 0, width: -100, height: 100 };
  assert.deepEqual(mapBox({ x: 0, y: 0, width: 10, height: 10 }, group, flipped), {
    x: 90,
    y: 0,
    width: 10,
    height: 10,
  });
});

test("unionBox spans every box and skips missing ones", () => {
  assert.equal(unionBox([]), null);
  assert.deepEqual(
    unionBox([
      { x: 10, y: 10, width: 10, height: 10 },
      null,
      { x: -5, y: 15, width: 10, height: 20 },
    ]),
    { x: -5, y: 10, width: 25, height: 25 }
  );
});

test("unionBox leaves out boxes that are not finite", () => {
  const box = { x: 1, y: 2, width: 3, height: 4 };
  assert.deepEqual(
    unionBox([
      { x: Infinity, y: Infinity, width: -Infinity, height: -Infinity },
      box,
      { x: NaN, y: 0, width: 1, height: 1 },
    ]),
    box
  );
  assert.equal(unionBox([{ x: NaN, y: 0, width: 1, height: 1 }]), null);
});

test("containsBox and boxFromPoints", () => {
  const area = boxFromPoints({ x: 50, y: 40 }, { x: 0, y: 0 });
  assert.deepEqual(area, { x: 0, y: 0, width: 50, height: 40 });
  assert.equal(containsBox(area, { x: 10, y: 10, width: 40, height: 30 }), true);
  assert.equal(containsBox(area, { x: 10, y: 10, width: 41, height: 30 }), false);
});

test("moves stop at the limits of the world", () => {
  const box = { x: MAX - 150, y: -MAX + 10, width: 100, height: 20 };
  assert.deepEqual(moveWithinWorld(box, 10, -5), [10, -5]);
  assert.deepEqual(moveWithinWorld(box, 500, -500), [50, -10]);
  assert.deepEqual(moveWithinWorld(box, -500, 500), [-500, 500]);
  // Already past a limit: it may still move back, never further.
  const past = { x: MAX + 10, y: 0, width: 10, height: 10 };
  assert.deepEqual(moveWithinWorld(past, 5, 0), [0, 0]);
  assert.deepEqual(moveWithinWorld(past, -5, 0), [-5, 0]);
  assert.deepEqual(moveWithinWorld(null, 5, 5), [5, 5]);
});

test("boxes are cut to the limits of the world", () => {
  assert.deepEqual(clipToWorld(BOX), BOX);
  assert.deepEqual(
    clipToWorld({ x: MAX - 10, y: -MAX - 10, width: 100, height: 30 }),
    { x: MAX - 10, y: -MAX, width: 10, height: 20 }
  );
});

test("turns that would take items past the limits of the world", () => {
  const pivot = { x: 0, y: 0 };
  assert.equal(turnsWithinWorld([BOX, null], pivot), true);
  // As wide as the world, but thin: it turns within it.
  const wide = { x: -MAX + 1000, y: -10, width: 2 * MAX - 2000, height: 20 };
  assert.equal(turnsWithinWorld([wide], pivot), true);
  // Far from the pivot: turned 45 degrees, it would be past MAX.
  const corner = { x: MAX * 0.8, y: MAX * 0.8, width: 10, height: 10 };
  assert.equal(turnsWithinWorld([corner], pivot), false);
  // About its own centre, near the edge.
  const edge = { x: MAX - 100, y: 0, width: 50, height: 50 };
  assert.equal(turnsWithinWorld([edge], { x: MAX - 75, y: 25 }), true);
  assert.equal(turnsWithinWorld([edge], { x: 0, y: 0 }), true);
  assert.equal(turnsWithinWorld([edge], { x: -MAX / 2, y: 0 }), false);
});
