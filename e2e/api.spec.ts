import {
  test,
  openApp,
  drawShape,
  itemCount,
  worldToClient,
  expect,
} from "./helpers";
import type { Page } from "@playwright/test";

/**
 * The public methods that the other specs do not go through, each checked
 * against what the API reference says it does.
 */

const rect = (id: string, x1: number, y1 = 0, fill?: string) => ({
  id,
  type: "rect",
  data: {
    x1,
    y1,
    x2: x1 + 50,
    y2: y1 + 50,
    options: fill ? { fill, fillStyle: "solid" } : {},
  },
});

/** Replace the board's items (a fresh undo history). */
const load = (page: Page, items: object[]) =>
  page.evaluate(
    (items) => (document.getElementById("app") as any).importItems(items),
    items
  );

const ids = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItems()
      .map((item: any) => item.getId())
  );

const canUndo = (page: Page) =>
  page.evaluate(() => (document.getElementById("app") as any).canUndo());

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("batch records several changes as one undo step", async ({ page }) => {
  await load(page, [rect("a", 0), rect("b", 100)]);
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.batch(() => {
      app.partialItemUpdateById("a", { x1: 300, x2: 350 }, true);
      app.removeItemById("b", true);
    });
  });
  expect(await ids(page)).toEqual(["a"]);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await ids(page)).toEqual(["a", "b"]);
  expect(
    await page.evaluate(
      () => (document.getElementById("app") as any).exportItems()[0].data.x1
    )
  ).toBe(0);
  expect(await canUndo(page)).toBe(false);
});

test("removeItemsByIds emits a remove for each item, as one undo step", async ({
  page,
}) => {
  await load(page, [rect("a", 0), rect("b", 100), rect("c", 200)]);
  const removed = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const seen: string[] = [];
    app.addEventListener("items-updated", (e: CustomEvent) => {
      if (e.detail.type === "remove") {
        seen.push(e.detail.itemId);
      }
    });
    app.removeItemsByIds(["a", "c"], true);
    return seen;
  });
  expect(removed).toEqual(["a", "c"]);
  expect(await ids(page)).toEqual(["b"]);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await ids(page)).toEqual(["a", "b", "c"]);
  expect(await canUndo(page)).toBe(false);
});

test("removeItemsByIds is silent by default", async ({ page }) => {
  await load(page, [rect("a", 0), rect("b", 100)]);
  const events = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    let count = 0;
    app.addEventListener("items-updated", () => count++);
    app.removeItemsByIds(["a"]);
    return count;
  });
  expect(events).toBe(0);
  expect(await ids(page)).toEqual(["b"]);
  expect(await canUndo(page)).toBe(false);
});

test("setItems replaces the items, without events or an undo step", async ({
  page,
}) => {
  await load(page, [rect("a", 0), rect("b", 100), rect("c", 200)]);
  const events = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    let count = 0;
    app.addEventListener("items-updated", () => count++);
    const [a, , c] = app.getItems();
    app.setItems([c, a]);
    return count;
  });
  expect(events).toBe(0);
  expect(await ids(page)).toEqual(["c", "a"]);
  expect(await canUndo(page)).toBe(false);
});

test("importItems with resetHistory: false keeps the local undo steps", async ({
  page,
}) => {
  await drawShape(page, "rect", -80, -40, 40, 40);
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    // A peer's change arrives: the whole board, with one more item.
    app.importItems(
      [
        ...app.exportItems(),
        {
          id: "peer",
          type: "rect",
          data: { x1: 200, y1: 0, x2: 250, y2: 50, options: {} },
        },
      ],
      { resetHistory: false }
    );
    const before = app.canUndo();
    app.undo();
    return { before, ids: app.getItems().map((item: any) => item.getId()) };
  });
  // The drawing can still be undone, and undoing it leaves the peer's item.
  expect(result).toEqual({ before: true, ids: ["peer"] });
});

test("getItemAt finds the topmost item at a point, by its shape", async ({
  page,
}) => {
  await load(page, [
    rect("back", 0, 0, "#ff0000"),
    rect("front", 30, 0, "#0000ff"),
    {
      id: "line",
      type: "line",
      data: { x1: 0, y1: 200, x2: 200, y2: 200, options: {} },
    },
  ]);
  const at = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) =>
        (document.getElementById("app") as any).getItemAt(x, y)?.getId() ??
        null,
      [x, y]
    );
  expect(await at(10, 25)).toBe("back");
  // Both cover it: the one on top.
  expect(await at(40, 25)).toBe("front");
  expect(await at(100, 200)).toBe("line");
  // Inside the line's box, but away from its stroke.
  expect(await at(100, 150)).toBe(null);
  expect(await at(-500, -500)).toBe(null);
});

test("setZoomAtPoint keeps the point where it is on screen, within 25–400%", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const coords = app.getCoordsContext();
    const before = coords.convertToCanvas(100, 50);
    app.setZoomAtPoint(2, before.x, before.y);
    const after = coords.convertToCanvas(100, 50);
    const zoom = coords.getZoom();
    app.setZoomAtPoint(10, 0, 0);
    const max = coords.getZoom();
    app.setZoomAtPoint(0.01, 0, 0);
    return { before, after, zoom, max, min: coords.getZoom() };
  });
  expect(result.zoom).toBe(2);
  expect(result.after.x).toBeCloseTo(result.before.x, 5);
  expect(result.after.y).toBeCloseTo(result.before.y, 5);
  expect(result.max).toBe(4);
  expect(result.min).toBe(0.25);
});

test("scrollItemsIntoView pans until the items show clear of the panels", async ({
  page,
}) => {
  await load(page, [rect("far", 5000, 5000)]);
  const shown = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    await app.scrollItemsIntoView(["far"]);
    const coords = app.getCoordsContext();
    const from = coords.convertToCanvas(5000, 5000);
    const to = coords.convertToCanvas(5050, 5050);
    const area = app.getClearViewRect();
    return (
      from.x >= area.left &&
      from.y >= area.top &&
      to.x <= area.right &&
      to.y <= area.bottom
    );
  });
  expect(shown).toBe(true);
});

test("cancelAreaExport leaves area-select mode", async ({ page }) => {
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.setCurrentTool("rect");
    app.startAreaExport();
    app.cancelAreaExport();
  });
  // A drag draws with the tool again, instead of picking an area.
  const a = await worldToClient(page, -100, -50);
  const b = await worldToClient(page, 100, 50);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => itemCount(page)).toBe(1);
});
