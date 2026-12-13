import { test } from "node:test";
import assert from "node:assert/strict";
import { clearArea, panToReveal } from "../src/lib/clearArea.ts";

const VIEW = { left: 0, top: 0, right: 1000, bottom: 700 };
const TOOLBAR = { left: 72, top: 16, right: 700, bottom: 60 };
const MENU = { left: 16, top: 16, right: 60, bottom: 60 };
const PANEL = { left: 16, top: 76, right: 256, bottom: 500 };
const FOOTER = { left: 16, top: 650, right: 200, bottom: 684 };

test("each panel is taken off from the side that keeps the most room", () => {
  assert.deepEqual(clearArea(VIEW, [MENU, TOOLBAR, PANEL, FOOTER]), {
    left: 264,
    top: 68,
    right: 1000,
    bottom: 700,
  });
});

test("without panels, the whole view is clear", () => {
  assert.deepEqual(clearArea(VIEW, []), VIEW);
});

test("a panel across a narrow board leaves the part below it", () => {
  const view = { left: 0, top: 0, right: 400, bottom: 700 };
  const panel = { left: 16, top: 76, right: 384, bottom: 400 };
  const toolbar = { left: 72, top: 16, right: 384, bottom: 60 };
  assert.deepEqual(clearArea(view, [toolbar, panel]), {
    left: 0,
    top: 408,
    right: 400,
    bottom: 700,
  });
});

test("too little room left gives the whole view", () => {
  const view = { left: 0, top: 0, right: 300, bottom: 200 };
  const panel = { left: 0, top: 0, right: 300, bottom: 180 };
  assert.deepEqual(clearArea(view, [panel]), view);
});

test("a box is panned just enough to be inside, or centred when too big", () => {
  const area = { left: 100, top: 100, right: 500, bottom: 400 };
  assert.deepEqual(
    panToReveal({ left: 200, top: 200, right: 300, bottom: 300 }, area),
    { dx: 0, dy: 0 }
  );
  assert.deepEqual(
    panToReveal({ left: 20, top: 450, right: 120, bottom: 500 }, area),
    { dx: 80, dy: -100 }
  );
  assert.deepEqual(
    panToReveal({ left: 0, top: 0, right: 600, bottom: 50 }, area),
    { dx: 0, dy: 100 }
  );
});
