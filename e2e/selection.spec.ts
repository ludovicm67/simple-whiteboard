import { test } from "@playwright/test";
import { openApp, worldToClient, expect } from "./helpers";
import type { Page } from "@playwright/test";

/**
 * The selection box is drawn this far (in canvas pixels, so world units at
 * 100%) outside the item's bounding box: its handles sit on it.
 */
const PAD = 4;

/** Put a single item on the board and select it with the pointer tool. */
const selectOnly = async (page: Page, item: object) => {
  await page.evaluate((item) => {
    const app = document.getElementById("app") as any;
    app.importItems([item]);
    app.setCurrentTool("pointer");
    app.setSelectedItemId((item as any).id);
  }, item);
};

/** The data of the only item on the board. */
const data = (page: Page) =>
  page.evaluate(
    () => (document.getElementById("app") as any).exportItems()[0].data
  );

/** Drag with the mouse between two world points. */
const drag = async (
  page: Page,
  from: [number, number],
  to: [number, number],
  options: { shift?: boolean } = {}
) => {
  const a = await worldToClient(page, ...from);
  const b = await worldToClient(page, ...to);
  if (options.shift) {
    await page.keyboard.down("Shift");
  }
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  if (options.shift) {
    await page.keyboard.up("Shift");
  }
};

const RECT = {
  id: "rect",
  type: "rect",
  data: { x1: -100, y1: -50, x2: 100, y2: 50, options: { strokeWidth: 2 } },
};

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("a side of the box resizes along its own axis only", async ({ page }) => {
  await selectOnly(page, RECT);
  // Anywhere along the right side, not only at its middle.
  await drag(page, [100 + PAD, 30], [160 + PAD, 80]);
  expect(await data(page)).toMatchObject({ x1: -100, y1: -50, x2: 160, y2: 50 });

  await drag(page, [0, -50 - PAD], [40, -90 - PAD]);
  expect(await data(page)).toMatchObject({ x1: -100, y1: -90, x2: 160, y2: 50 });
});

test("a side is a target 24 pixels thick, like the corners", async ({
  page,
}) => {
  await selectOnly(page, RECT);
  // 10 pixels outside the right side, then 10 inside the bottom one.
  await drag(page, [100 + PAD + 10, 0], [150 + PAD + 10, 0]);
  expect(await data(page)).toMatchObject({ x1: -100, x2: 150 });
  await drag(page, [0, 50 + PAD - 10], [0, 80 + PAD - 10]);
  expect(await data(page)).toMatchObject({ y1: -50, y2: 80 });
});

test("a corner moves both sides, and keeps the opposite corner", async ({
  page,
}) => {
  await selectOnly(page, RECT);
  await drag(page, [-100 - PAD, -50 - PAD], [-140 - PAD, -70 - PAD]);
  expect(await data(page)).toMatchObject({ x1: -140, y1: -70, x2: 100, y2: 50 });
});

test("Shift keeps the proportions", async ({ page }) => {
  await selectOnly(page, RECT);
  await drag(page, [100 + PAD, 50 + PAD], [300 + PAD, 60 + PAD], {
    shift: true,
  });
  const { x1, y1, x2, y2 } = await data(page);
  expect([x1, y1]).toEqual([-100, -50]);
  // Twice as wide, so twice as high.
  expect(x2 - x1).toBeCloseTo(400, 0);
  expect(y2 - y1).toBeCloseTo(200, 0);
});

test("an item never gets flipped or crushed", async ({ page }) => {
  await selectOnly(page, RECT);
  await drag(page, [100 + PAD, 0], [-300, 0]);
  const { x1, x2 } = await data(page);
  expect(x1).toBe(-100);
  expect(x2).toBeGreaterThan(x1);
});

test("a circle stays round", async ({ page }) => {
  await selectOnly(page, {
    id: "circle",
    type: "circle",
    data: { x: 0, y: 0, diameter: 100, options: { strokeWidth: 2 } },
  });
  // Dragging the right side grows it around its middle.
  await drag(page, [50 + PAD, 10], [100 + PAD, 10]);
  const { x, y, diameter } = await data(page);
  expect(diameter).toBeCloseTo(150, 0);
  expect(x).toBeCloseTo(25, 0);
  expect(y).toBeCloseTo(0, 0);
});

test("text scales its font with the box", async ({ page }) => {
  await selectOnly(page, {
    id: "text",
    type: "text",
    data: {
      x: 0,
      y: 0,
      content: "Hello",
      options: { fontSize: 20, fontFamily: "sans-serif", color: "#000000" },
    },
  });
  const box = await page.evaluate(() =>
    (document.getElementById("app") as any).getItems()[0].getBoundingBox()
  );
  const right = box.x + box.width + PAD;
  const bottom = box.y + box.height + PAD;
  await drag(page, [right, bottom], [right + box.width, bottom + box.height]);
  const { options } = await data(page);
  expect(options.fontSize).toBeGreaterThan(35);
});

test("a freehand stroke is scaled with its box", async ({ page }) => {
  await selectOnly(page, {
    id: "pen",
    type: "pen",
    data: {
      path: [
        { x: 0, y: 0 },
        { x: 50, y: 50 },
        { x: 100, y: 0 },
      ],
      options: { color: "#000000", size: 4 },
    },
  });
  // The box includes half of the stroke (2) on every side.
  await drag(page, [100 + 2 + PAD, 25], [200 + 2 + PAD, 25]);
  const { path } = await data(page);
  expect(path[0].x).toBeCloseTo(0, 0);
  expect(path[1].x).toBeCloseTo(100, 0);
  expect(path[2].x).toBeCloseTo(200, 0);
  expect(path[1].y).toBeCloseTo(50, 0);
});

test("the cursor shows which way a handle resizes", async ({ page }) => {
  await selectOnly(page, RECT);
  const cursorAt = async (wx: number, wy: number) => {
    const p = await worldToClient(page, wx, wy);
    await page.mouse.move(p.x, p.y);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    );
    return page.evaluate(() =>
      (document.getElementById("app") as any).getCursor()
    );
  };
  expect(await cursorAt(100 + PAD, 10)).toBe("ew-resize");
  expect(await cursorAt(-20, 50 + PAD)).toBe("ns-resize");
  expect(await cursorAt(100 + PAD, 50 + PAD)).toBe("nwse-resize");
  expect(await cursorAt(-100 - PAD, 50 + PAD)).toBe("nesw-resize");
  expect(await cursorAt(0, 0)).toBe("move");
});

test("lines and arrows keep a handle on each end, and no box", async ({
  page,
}) => {
  await selectOnly(page, {
    id: "arrow",
    type: "arrow",
    data: { x1: -100, y1: -50, x2: 100, y2: 50, options: { strokeWidth: 2 } },
  });
  // The corner of its (undrawn) box resizes nothing, nor moves it.
  await drag(page, [100 + PAD, -50 - PAD], [150, -100]);
  expect(await data(page)).toMatchObject({ x1: -100, y1: -50, x2: 100, y2: 50 });

  // That press landed on nothing, so it also cleared the selection.
  await page.evaluate(() =>
    (document.getElementById("app") as any).setSelectedItemId("arrow")
  );

  // Its end does.
  await drag(page, [100, 50], [150, 80]);
  expect(await data(page)).toMatchObject({ x1: -100, y1: -50, x2: 150, y2: 80 });
});

for (const axis of ["width", "height"] as const) {
  test(`a freehand stroke squeezed to its minimum ${axis} grows back`, async ({
    page,
  }) => {
    await selectOnly(page, {
      id: "pen",
      type: "pen",
      data: {
        path: [
          { x: 0, y: 0 },
          { x: 60, y: 120 },
          { x: 150, y: 30 },
        ],
        options: { color: "#000000", size: 4 },
      },
    });
    const box = () =>
      page.evaluate(() =>
        (document.getElementById("app") as any).getItems()[0].getBoundingBox()
      );

    // Squeeze it flat with the right (or bottom) side, in one drag…
    let b = await box();
    if (axis === "width") {
      const y = b.y + b.height / 2;
      await drag(page, [b.x + b.width + PAD, y], [-400, y]);
    } else {
      const x = b.x + b.width / 2;
      await drag(page, [x, b.y + b.height + PAD], [x, -400]);
    }
    b = await box();
    expect(axis === "width" ? b.width : b.height).toBeLessThan(10);

    // …then grow it again, in another one.
    if (axis === "width") {
      const y = b.y + b.height / 2;
      await drag(page, [b.x + b.width + PAD, y], [b.x + 300, y]);
    } else {
      const x = b.x + b.width / 2;
      await drag(page, [x, b.y + b.height + PAD], [x, b.y + 300]);
    }

    // The stroke has its shape back: the middle point is where it was,
    // relative to the two ends.
    const { path } = await data(page);
    const key = axis === "width" ? "x" : "y";
    const span = path[2][key] - path[0][key];
    const expected = axis === "width" ? 60 / 150 : 120 / 30;
    expect(Math.abs(span)).toBeGreaterThan(20);
    expect((path[1][key] - path[0][key]) / span).toBeCloseTo(expected, 1);
  });
}
