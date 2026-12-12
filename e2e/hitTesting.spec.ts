import { test } from "@playwright/test";
import {
  openApp,
  setTool,
  worldToClient,
  selectAt,
  selectedId,
  expect,
} from "./helpers";
import type { Page } from "@playwright/test";

const ITEMS = [
  // A long diagonal line: its box is a large, mostly empty square.
  {
    id: "line",
    type: "line",
    data: { x1: -300, y1: -200, x2: -100, y2: 0, options: { strokeWidth: 2 } },
  },
  // An L-shaped stroke: the inside of the L is empty.
  {
    id: "pen",
    type: "pen",
    data: {
      path: [
        { x: 0, y: -200 },
        { x: 0, y: -100 },
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 200, y: 0 },
      ],
      options: { color: "#000000", size: 4 },
    },
  },
  // A circle: the corners of its box are outside of it.
  {
    id: "circle",
    type: "circle",
    data: { x: -200, y: 150, diameter: 160, options: { strokeWidth: 2 } },
  },
  {
    id: "rect",
    type: "rect",
    data: { x1: 60, y1: 80, x2: 220, y2: 200, options: { strokeWidth: 2 } },
  },
];

/** The id of the item the pointer hovers, once the hover has caught up. */
const hoveredAt = async (page: Page, wx: number, wy: number) => {
  const p = await worldToClient(page, wx, wy);
  await page.mouse.move(p.x, p.y);
  // Hover follows the pointer once per frame.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  return page.evaluate(() =>
    (document.getElementById("app") as any).getHoveredItemId()
  );
};

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await page.evaluate((items) => {
    (document.getElementById("app") as any).importItems(items);
  }, ITEMS);
  await setTool(page, "pointer");
});

test("thin strokes are only picked near the stroke itself", async ({ page }) => {
  // Far from the diagonal, though inside its box.
  expect(await hoveredAt(page, -120, -180)).toBeNull();
  // On it, and a few pixels off it.
  expect(await hoveredAt(page, -200, -100)).toBe("line");
  expect(await hoveredAt(page, -200, -96)).toBe("line");

  // Inside the L of the freehand stroke: nothing.
  expect(await hoveredAt(page, 100, -100)).toBeNull();
  expect(await hoveredAt(page, 0, -100)).toBe("pen");
  expect(await hoveredAt(page, 150, 3)).toBe("pen");

  // A click picks the same way.
  await selectAt(page, -120, -180);
  expect(await selectedId(page)).toBeNull();
  await selectAt(page, -150, -50);
  expect(await selectedId(page)).toBe("line");
});

test("a circle is picked inside it, not in the corners of its box", async ({
  page,
}) => {
  expect(await hoveredAt(page, -275, 75)).toBeNull();
  expect(await hoveredAt(page, -200, 150)).toBe("circle");
  expect(await hoveredAt(page, -200, 75)).toBe("circle");
});

test("area-like items are still picked anywhere inside", async ({ page }) => {
  expect(await hoveredAt(page, 140, 140)).toBe("rect");
  await selectAt(page, 140, 140);
  expect(await selectedId(page)).toBe("rect");
});

test("a selected stroke can be dragged from anywhere in its box", async ({
  page,
}) => {
  await selectAt(page, 0, -100);
  expect(await selectedId(page)).toBe("pen");

  // Inside the L, away from the stroke, but inside the drawn selection box.
  const from = await worldToClient(page, 100, -100);
  const to = await worldToClient(page, 150, -50);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();

  const data = await page.evaluate(
    () =>
      (document.getElementById("app") as any)
        .exportItems()
        .find((item: any) => item.id === "pen").data
  );
  expect(data.path[0].x).toBeCloseTo(50, 0);
  expect(data.path[0].y).toBeCloseTo(-150, 0);
});

test("a selected line has no box to grab: only the line itself", async ({
  page,
}) => {
  await selectAt(page, -200, -100);
  expect(await selectedId(page)).toBe("line");
  // Far from the line, inside its box: this clears the selection instead.
  await selectAt(page, -120, -180);
  expect(await selectedId(page)).toBeNull();
});

test("the topmost item under the pointer wins", async ({ page }) => {
  // Import everything again, with a line on top of the rectangle.
  await page.evaluate((items) => {
    (document.getElementById("app") as any).importItems([
      ...items,
      {
        id: "over",
        type: "line",
        data: { x1: 40, y1: 140, x2: 240, y2: 140, options: { strokeWidth: 2 } },
      },
    ]);
  }, ITEMS);
  // On the line that crosses the rectangle: the line, drawn on top.
  expect(await hoveredAt(page, 140, 140)).toBe("over");
  // Elsewhere in the rectangle: the rectangle.
  expect(await hoveredAt(page, 140, 100)).toBe("rect");
});
