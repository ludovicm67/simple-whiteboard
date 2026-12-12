import { test } from "@playwright/test";
import { openApp, worldToClient, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** The selection box is drawn this far outside the item, at 100% zoom. */
const PAD = 4;
/** The rotate handle sits this far above the selection box. */
const HANDLE = 24;

const rect = (
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  extra: object = {}
) => ({
  id,
  type: "rect",
  data: { x1, y1, x2, y2, options: { strokeWidth: 2 }, ...extra },
});

/** A 200 × 100 rectangle centred on the origin. */
const RECT = rect("r", -100, -50, 100, 50);

const load = async (page: Page, items: object[], selected: string[] = []) => {
  await page.evaluate(
    ([items, selected]) => {
      const app = document.getElementById("app") as any;
      app.importItems(items);
      app.setCurrentTool("pointer");
      app.setSelectedItemIds(selected);
    },
    [items, selected] as const
  );
};

const item = (page: Page, id: string) =>
  page.evaluate((id) => {
    const found = (document.getElementById("app") as any).getItemById(id);
    return {
      rotation: found.getRotation(),
      data: found.export().data,
      bounds: found.getBounds(),
    };
  }, id);

const selectedIds = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getSelectedItemIds()
  );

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
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
  if (options.shift) {
    await page.keyboard.up("Shift");
  }
};

const click = async (page: Page, x: number, y: number) => {
  const p = await worldToClient(page, x, y);
  await page.mouse.click(p.x, p.y);
};

const closeTo = (actual: number, expected: number, within = 1) =>
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(within);

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("the handle above the selection turns the item", async ({ page }) => {
  await load(page, [RECT], ["r"]);
  // From above the centre to its right: a quarter turn clockwise.
  await drag(page, [0, -50 - PAD - HANDLE], [150, 0]);
  const { rotation, data } = await item(page, "r");
  closeTo(rotation, 90);
  // It turned in place: its own box did not move.
  expect(data).toMatchObject({ x1: -100, y1: -50, x2: 100, y2: 50 });

  // A single undo step.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect((await item(page, "r")).rotation).toBe(0);
});

test("Shift snaps the angle to steps of 15°", async ({ page }) => {
  await load(page, [RECT], ["r"]);
  // About 50° from straight up.
  const angle = (-90 + 50) * (Math.PI / 180);
  await drag(
    page,
    [0, -50 - PAD - HANDLE],
    [150 * Math.cos(angle), 150 * Math.sin(angle)],
    { shift: true }
  );
  expect((await item(page, "r")).rotation).toBe(45);
});

test("a turned item is picked by its turned shape", async ({ page }) => {
  await load(page, [rect("r", -50, -50, 50, 50, { rotation: 45 })]);
  // A corner of the box around the turned square, outside the square itself.
  await click(page, -62, -62);
  expect(await selectedIds(page)).toEqual([]);
  // Its top corner now points up, at about (0, -70).
  await click(page, 0, -64);
  expect(await selectedIds(page)).toEqual(["r"]);
});

test("a turned item resizes in its own frame, the other side staying put", async ({
  page,
}) => {
  await load(page, [{ ...RECT, data: { ...RECT.data, rotation: 90 } }], ["r"]);
  // Turned a quarter, its right side ("e") is now at the bottom.
  await drag(page, [0, 100 + PAD], [0, 150 + PAD]);
  const { data, bounds, rotation } = await item(page, "r");
  expect(rotation).toBe(90);
  closeTo(data.x2 - data.x1, 250);
  closeTo(data.y2 - data.y1, 100);
  // Its top (its own left side) did not move.
  closeTo(bounds.y, -100);
  closeTo(bounds.y + bounds.height, 150);
  closeTo(bounds.x, -50);
});

test("several items turn together around their middle", async ({ page }) => {
  await load(
    page,
    [
      rect("a", -200, -50, -100, 50),
      rect("b", 100, -50, 200, 50),
      {
        id: "line",
        type: "line",
        data: { x1: -50, y1: 0, x2: 50, y2: 0, options: { strokeWidth: 2 } },
      },
    ],
    ["a", "b", "line"]
  );
  // The group spans y -50..50: its handle is above the middle.
  await drag(page, [0, -50 - PAD - HANDLE], [200, 0]);
  const a = await item(page, "a");
  const b = await item(page, "b");
  const line = await item(page, "line");
  closeTo(a.rotation, 90);
  closeTo(b.rotation, 90);
  // a went from the left of the middle to above it, b below it.
  closeTo((a.data.x1 + a.data.x2) / 2, 0);
  closeTo((a.data.y1 + a.data.y2) / 2, -150);
  closeTo((b.data.y1 + b.data.y2) / 2, 150);
  // The line turned its ends: it is now upright, with no rotation of its own.
  expect(line.rotation).toBe(0);
  closeTo(line.data.x1, 0);
  closeTo(line.data.x2, 0);
  closeTo(Math.abs(line.data.y2 - line.data.y1), 100);
});

test("the context menu turns by a quarter, as one undo step", async ({
  page,
}) => {
  await load(page, [RECT]);
  const p = await worldToClient(page, -100, 0);
  await page.mouse.click(p.x, p.y, { button: "right" });
  await page
    .locator("simple-whiteboard .context-menu")
    .getByRole("menuitem", { name: "Rotate right" })
    .click();
  expect((await item(page, "r")).rotation).toBe(90);

  await page.evaluate(() => (document.getElementById("app") as any).rotateItems(["r"], -180));
  expect((await item(page, "r")).rotation).toBe(270);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect((await item(page, "r")).rotation).toBe(90);
});

test("the rotation is exported only when there is one", async ({ page }) => {
  await load(page, [RECT, rect("t", 200, 0, 300, 100, { rotation: -30 })]);
  const exported = await page.evaluate(() =>
    (document.getElementById("app") as any).exportItems()
  );
  expect(exported[0].data).not.toHaveProperty("rotation");
  expect(exported[1].data.rotation).toBe(330);
});

test("a peer's turn is applied", async ({ page }) => {
  await load(page, [RECT]);
  await page.evaluate(() =>
    (document.getElementById("app") as any).partialItemUpdateById(
      "r",
      { rotation: 45 },
      false
    )
  );
  expect((await item(page, "r")).rotation).toBe(45);
});

test("an invalid rotation is refused", async ({ page }) => {
  const count = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const silence = console.error;
    console.error = () => {};
    app.importItems([
      {
        id: "bad",
        type: "rect",
        data: {
          x1: 0,
          y1: 0,
          x2: 10,
          y2: 10,
          rotation: "a lot",
          options: {},
        },
      },
    ]);
    console.error = silence;
    return app.getItems().length;
  });
  expect(count).toBe(0);
});

test("the marquee goes by the turned shape", async ({ page }) => {
  // A long bar standing upright: its box reaches y -100..100.
  await load(page, [rect("bar", -100, -10, 100, 10, { rotation: 90 })]);
  await drag(page, [-150, -60], [150, 60]);
  expect(await selectedIds(page)).toEqual([]);
  await drag(page, [-50, -150], [50, 150]);
  expect(await selectedIds(page)).toEqual(["bar"]);
});

test("the text editor turns with the text", async ({ page }) => {
  await load(page, [
    {
      id: "text",
      type: "text",
      data: {
        x: -50,
        y: -12,
        content: "Hello",
        rotation: 30,
        options: { fontSize: 24, fontFamily: "sans-serif", color: "#000000" },
      },
    },
  ]);
  await page.evaluate(() =>
    (document.getElementById("app") as any).editItem("text")
  );
  const editor = page.locator("simple-whiteboard textarea");
  await expect(editor).toBeVisible();
  expect(await editor.evaluate((el) => (el as HTMLElement).style.transform)).toBe(
    "rotate(30deg)"
  );
});

test("a group holding a turned item keeps its proportions", async ({
  page,
}) => {
  await load(
    page,
    [rect("a", -200, -50, -100, 50), rect("t", 100, -50, 200, 50, { rotation: 45 })],
    ["a", "t"]
  );
  const before = await item(page, "t");
  // Drag the group's right side further right: the whole group scales up,
  // heights included, rather than skewing the turned square.
  const right = before.bounds.x + before.bounds.width;
  await drag(page, [right + PAD, 0], [right + 100 + PAD, 0]);
  const a = await item(page, "a");
  const t = await item(page, "t");
  expect(a.data.y2 - a.data.y1).toBeGreaterThan(110);
  closeTo(a.data.x2 - a.data.x1, a.data.y2 - a.data.y1);
  closeTo(t.data.x2 - t.data.x1, t.data.y2 - t.data.y1);
  expect(t.rotation).toBe(45);
});
