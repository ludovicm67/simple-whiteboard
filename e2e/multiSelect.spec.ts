import { test } from "@playwright/test";
import { openApp, worldToClient, expect, itemCount } from "./helpers";
import type { Page } from "@playwright/test";

/** The selection box is drawn this far outside the items, at 100% zoom. */
const PAD = 4;

const rect = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
  id,
  type: "rect",
  data: { x1, y1, x2, y2, options: { strokeWidth: 2 } },
});

/** Three rectangles side by side: a, b and c. */
const ITEMS = [
  rect("a", -300, -50, -200, 50),
  rect("b", -100, -50, 0, 50),
  rect("c", 100, -50, 200, 50),
];

const load = async (page: Page, items: object[] = ITEMS) => {
  await page.evaluate((items) => {
    const app = document.getElementById("app") as any;
    app.importItems(items);
    app.setCurrentTool("pointer");
  }, items);
};

const selectedIds = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getSelectedItemIds()
  );

const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (ids) => (document.getElementById("app") as any).setSelectedItemIds(ids),
    ids
  );

/** The data of every item, by id. */
const dataById = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      (document.getElementById("app") as any)
        .exportItems()
        .map((item: any) => [item.id, item.data])
    )
  );

const order = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItems()
      .map((item: any) => item.getId())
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

const click = async (page: Page, x: number, y: number, shift = false) => {
  const p = await worldToClient(page, x, y);
  // `mouse.click` has no modifiers option: hold Shift on the keyboard.
  if (shift) {
    await page.keyboard.down("Shift");
  }
  await page.mouse.click(p.x, p.y);
  if (shift) {
    await page.keyboard.up("Shift");
  }
};

const focusCanvas = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).shadowRoot
      .querySelector("canvas")
      .focus()
  );

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("dragging on the empty canvas selects the items entirely inside", async ({
  page,
}) => {
  await load(page);
  // Around a and b, and only half of c.
  await drag(page, [-350, -100], [150, 100]);
  expect(await selectedIds(page)).toEqual(["a", "b"]);
});

test("Shift adds to the selection, and takes an item out again", async ({
  page,
}) => {
  await load(page);
  await click(page, -250, -50);
  expect(await selectedIds(page)).toEqual(["a"]);

  await click(page, 150, -50, true);
  expect(await selectedIds(page)).toEqual(["a", "c"]);

  // On a's right side: its top one is also the group's, which resizes it.
  await click(page, -200, 0, true);
  expect(await selectedIds(page)).toEqual(["c"]);

  // A Shift marquee adds what it surrounds to what is already selected.
  await drag(page, [-350, -100], [-150, 100], { shift: true });
  expect(await selectedIds(page)).toEqual(["c", "a"]);
});

test("clicking the empty canvas clears the selection", async ({ page }) => {
  await load(page);
  await select(page, ["a", "b"]);
  await click(page, 0, 250);
  expect(await selectedIds(page)).toEqual([]);
});

test("dragging one of the selected items moves them all", async ({ page }) => {
  await load(page);
  await select(page, ["a", "c"]);
  // Grab a by its right side (its left one is also the group's left side,
  // which resizes the group).
  await drag(page, [-200, 0], [-180, 30]);
  const data = await dataById(page);
  expect(data.a).toMatchObject({ x1: -280, y1: -20, x2: -180, y2: 80 });
  expect(data.c).toMatchObject({ x1: 120, y1: -20, x2: 220, y2: 80 });
  expect(data.b).toMatchObject({ x1: -100, y1: -50, x2: 0, y2: 50 });
  expect(await selectedIds(page)).toEqual(["a", "c"]);

  // One undo step puts both back.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  const undone = await dataById(page);
  expect(undone.a).toMatchObject({ x1: -300, x2: -200 });
  expect(undone.c).toMatchObject({ x1: 100, x2: 200 });
});

test("the box around the group can be grabbed anywhere", async ({ page }) => {
  await load(page);
  await select(page, ["a", "c"]);
  // Inside the group's box, over b: b is not selected, but the group is.
  await drag(page, [-150, 0], [-150, 40]);
  const data = await dataById(page);
  expect(data.a).toMatchObject({ y1: -10, y2: 90 });
  expect(data.c).toMatchObject({ y1: -10, y2: 90 });
  expect(data.b).toMatchObject({ y1: -50, y2: 50 });
});

test("the group resizes as a whole with its handles", async ({ page }) => {
  await load(page);
  await select(page, ["a", "c"]);
  // The group spans x -300..200, y -50..50: drag its right side 250 further,
  // which makes it half as wide again, from its left side.
  await drag(page, [200 + PAD, 0], [450 + PAD, 0]);
  const data = await dataById(page);
  expect(data.a.x1).toBeCloseTo(-300, 0);
  expect(data.a.x2).toBeCloseTo(-150, 0);
  expect(data.c.x1).toBeCloseTo(300, 0);
  expect(data.c.x2).toBeCloseTo(450, 0);
  expect(data.a).toMatchObject({ y1: -50, y2: 50 });
});

test("a circle in the group keeps it in proportion", async ({ page }) => {
  await load(page, [
    rect("a", -300, -50, -200, 50),
    {
      id: "circle",
      type: "circle",
      data: { x: 0, y: 0, diameter: 100, options: { strokeWidth: 2 } },
    },
  ]);
  await select(page, ["a", "circle"]);
  const before = await page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItemById("circle")
      .getBoundingBox()
  );
  // Group: x -300..~51, y -51..~51. Drag the bottom-right corner rightwards.
  const right = before.x + before.width;
  const bottom = before.y + before.height;
  await drag(page, [right + PAD, bottom + PAD], [right + 200 + PAD, bottom + PAD]);
  const after = await page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItemById("circle")
      .getBoundingBox()
  );
  expect(after.width).toBeGreaterThan(before.width + 20);
  expect(after.width).toBeCloseTo(after.height, 0);
});

test("lines in the group stretch with it, and stay level", async ({ page }) => {
  await load(page, [
    rect("a", -300, -50, -200, 50),
    {
      id: "line",
      type: "line",
      data: { x1: 0, y1: 0, x2: 100, y2: 0, options: { strokeWidth: 2 } },
    },
  ]);
  await select(page, ["a", "line"]);
  // Group: x -300..101, y -50..50. Drag the bottom down by 100.
  await drag(page, [0, 50 + PAD], [0, 150 + PAD]);
  const data = await dataById(page);
  expect(data.a.y2).toBeCloseTo(150, 0);
  // The line was in the middle of the group, and is still level.
  expect(data.line.y1).toBeCloseTo(data.line.y2, 5);
  expect(data.line.y1).toBeCloseTo(50, 0);
});

test("Backspace deletes every selected item as one undo step", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a", "b"]);
  await focusCanvas(page);
  await page.keyboard.press("Backspace");
  expect(await order(page)).toEqual(["c"]);
  expect(await selectedIds(page)).toEqual([]);

  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await itemCount(page)).toBe(3);
});

test("Ctrl/Cmd+A selects everything, Escape clears it", async ({ page }) => {
  await load(page);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+a");
  expect(await selectedIds(page)).toEqual(["a", "b", "c"]);
  await page.keyboard.press("Escape");
  expect(await selectedIds(page)).toEqual([]);
});

test("arrow keys nudge every selected item", async ({ page }) => {
  await load(page);
  await select(page, ["a", "b"]);
  await focusCanvas(page);
  await page.keyboard.press("Shift+ArrowRight");
  const data = await dataById(page);
  expect(data.a).toMatchObject({ x1: -290, x2: -190 });
  expect(data.b).toMatchObject({ x1: -90, x2: 10 });
  expect(data.c).toMatchObject({ x1: 100, x2: 200 });
});

test("the options panel counts the items, arranges and deletes them", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a", "b"]);
  const panel = page.locator("simple-whiteboard").locator(".tools-options");
  await expect(panel).toContainText("2 items selected");

  // Already at the back: those buttons are disabled.
  await expect(
    panel.getByRole("button", { name: "Send to back" })
  ).toBeDisabled();
  await panel.getByRole("button", { name: "Bring to front" }).click();
  // Both go over c, keeping their own order.
  expect(await order(page)).toEqual(["c", "a", "b"]);
  await expect(
    panel.getByRole("button", { name: "Bring to front" })
  ).toBeDisabled();

  await panel.getByRole("button", { name: "Delete" }).click();
  expect(await order(page)).toEqual(["c"]);
});

test("selecting a single item still shows its own options", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a", "b"]);
  await click(page, 150, -50);
  expect(await selectedIds(page)).toEqual(["c"]);
  const panel = page.locator("simple-whiteboard").locator(".tools-options");
  await expect(panel).not.toContainText("items selected");
  await expect(panel).toContainText("Stroke");
});
