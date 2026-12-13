import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openApp, drawShape, itemCount, trackErrors, expect } from "./helpers";

/**
 * What the board does must stay within the limits its peers and imports
 * enforce: otherwise its own items are refused everywhere else.
 */

/** Largest absolute world coordinate (`MAX_COORDINATE`). */
const MAX = 1_000_000;

/** Most items on a board (`MAX_ITEMS`). */
const MAX_ITEMS = 10_000;

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

/** What the board last announced to assistive technology. */
const status = async (page: Page) =>
  (
    await page
      .locator("simple-whiteboard")
      .locator('[role="status"]')
      .textContent()
  )?.trim();

/** What each tool says is wrong with each item on the board (`null`: fine). */
const problems = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    return app
      .exportItems()
      .map((item: any) =>
        app.getToolInstance(item.type).validateData(item.data)
      );
  });

/** Import a rectangle; whether it was imported. */
const importRect = (
  page: Page,
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) =>
  page.evaluate(
    ([itemId, box]) =>
      (document.getElementById("app") as any).importItem({
        id: itemId,
        type: "rect",
        data: { ...box, options: {} },
      }) !== null,
    [id, { x1, y1, x2, y2 }] as const
  );

/** The data of an item, as exported. */
const dataOf = (page: Page, id: string) =>
  page.evaluate(
    (itemId) =>
      (document.getElementById("app") as any).getItemById(itemId).export().data,
    id
  );

test("moving, resizing, duplicating and turning stop at the edge of the world", async ({
  page,
}) => {
  await importRect(page, "a", MAX - 100, 0, MAX - 10, 50);
  await page.evaluate(() =>
    (document.getElementById("app") as any).setSelectedItemId("a")
  );
  await page.locator("simple-whiteboard").locator("canvas").focus();

  // Nudged right, 10 units at a time: it stops at the edge.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Shift+ArrowRight");
  }
  expect((await dataOf(page, "a")).x2).toBeLessThanOrEqual(MAX);
  expect((await dataOf(page, "a")).x2).toBeGreaterThan(MAX - 10);

  // Resized past it, from the keyboard and through the API.
  await page.keyboard.press("Shift+Alt+ArrowRight");
  await page.keyboard.press("Shift+Alt+ArrowDown");
  await page.evaluate(
    (max) =>
      (document.getElementById("app") as any).resizeSelectionTo(max, max),
    MAX
  );
  const resized = await dataOf(page, "a");
  expect(
    Math.max(resized.x1, resized.x2, resized.y1, resized.y2)
  ).toBeLessThanOrEqual(MAX);

  // A copy lands next to it, never past the edge.
  await page.evaluate(() =>
    (document.getElementById("app") as any).duplicateSelection()
  );
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.copySelection();
    app.paste();
  });
  expect(await itemCount(page)).toBe(3);
  expect(await problems(page)).toEqual([null, null, null]);

  // Two items far apart, turned together about the middle: their corners
  // would leave the world, so they stay as they are.
  await page.evaluate(() => (document.getElementById("app") as any).clear());
  await importRect(page, "b", MAX - 100, MAX - 100, MAX - 10, MAX - 10);
  await importRect(page, "c", -MAX + 10, MAX - 100, -MAX + 100, MAX - 10);
  const before = [await dataOf(page, "b"), await dataOf(page, "c")];
  await page.evaluate(() =>
    (document.getElementById("app") as any).rotateItems(["b", "c"], 45)
  );
  expect([await dataOf(page, "b"), await dataOf(page, "c")]).toEqual(before);
});

/** Draw a pen stroke through canvas points, straight through the board. */
const drawStroke = (page: Page, points: [number, number][]) =>
  page.evaluate((path) => {
    const app = document.getElementById("app") as any;
    app.setCurrentTool("pen");
    app.handleDrawingStart(...path[0]);
    path.slice(1).forEach(([x, y]) => app.handleDrawingMove(x, y));
    app.handleDrawingEnd();
  }, points);

test("a pen stroke that would zigzag too much goes on as a new one", async ({
  page,
}) => {
  // A second board, kept in sync through the events, like a peer.
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const peer = document.createElement("simple-whiteboard") as any;
    peer.id = "peer";
    peer.innerHTML =
      '<simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>';
    document.body.append(peer);
    (window as any).events = [];
    app.addEventListener("items-updated", (e: CustomEvent) => {
      const d = e.detail;
      (window as any).events.push(d.type);
      if (d.type === "add") peer.importItem(d.item);
      if (d.type === "update") peer.updateItem(d.itemId, d.item);
      if (d.type === "partial-update")
        peer.partialItemUpdateById(d.itemId, d.updates, false);
      if (d.type === "remove") peer.removeItemById(d.itemId);
    });
  });
  await page.waitForFunction(
    () =>
      (document.getElementById("peer") as any)?.shadowRoot?.querySelectorAll(
        ".tools button"
      ).length === 12
  );

  // 1200 times across the same vertical lines: more than a stroke may.
  const zigzag = Array.from({ length: 1200 }, (_, i): [number, number] => [
    i % 2 ? 300 : 100,
    100 + i * 0.2,
  ]);
  await drawStroke(page, zigzag);
  expect(await itemCount(page)).toBe(2);
  expect(await problems(page)).toEqual([null, null]);
  // Not one event per point.
  const events: string[] = await page.evaluate(() => (window as any).events);
  expect(events.filter((type) => type === "add")).toHaveLength(2);
  expect(
    events.filter((type) => type === "partial-update").length
  ).toBeLessThan(40);

  // Every point is drawn (the second stroke starts where the first ends),
  // and the peer has the same strokes.
  const strokes = await page.evaluate(() =>
    (document.getElementById("app") as any).exportItems()
  );
  expect(strokes[0].data.path.length + strokes[1].data.path.length).toBe(1201);
  expect(strokes[1].data.path[0]).toEqual(strokes[0].data.path.at(-1));
  expect(
    await page.evaluate(() =>
      (document.getElementById("peer") as any).exportItems()
    )
  ).toEqual(strokes);

  // Both go with one undo.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await itemCount(page)).toBe(0);
});

test("a pen stroke tells peers about its new points once a frame", async ({
  page,
}) => {
  const counts = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    let updates = 0;
    app.addEventListener("items-updated", (e: CustomEvent) => {
      if (e.detail.type === "partial-update") updates++;
    });
    app.setCurrentTool("pen");
    app.handleDrawingStart(100, 100);
    for (let i = 1; i <= 10; i++) {
      app.handleDrawingMove(100 + i * 5, 100 + i * 3);
    }
    const sameFrame = updates;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const nextFrame = updates;
    app.handleDrawingMove(200, 200);
    app.handleDrawingEnd();
    return {
      sameFrame,
      nextFrame,
      atEnd: updates,
      points: app.exportItems()[0].data.path.length,
    };
  });
  expect(counts).toEqual({ sameFrame: 0, nextFrame: 1, atEnd: 2, points: 12 });
});

test("an exported item is a copy", async ({ page }) => {
  await drawShape(page, "pen", -100, -50, 50, 40);
  await drawShape(page, "rect", 60, -50, 120, 40);
  const unchanged = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const before = JSON.stringify(app.exportItems());
    for (const { data } of app.exportItems()) {
      data.path?.push({ x: 1e5, y: 1e5 });
      data.path?.forEach((point: any) => (point.x = 0));
      data.options.stroke = "#ff0000";
      data.options.size = 500;
    }
    return JSON.stringify(app.exportItems()) === before;
  });
  expect(unchanged).toBe(true);
});

test("malformed arguments to the API are ignored", async ({ page }) => {
  const errors = trackErrors(page);
  await drawShape(page, "rect", -100, -50, 50, 40);
  const thrown = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const id = app.getItems()[0].getId();
    const calls = [
      () => app.partialItemUpdateById(id, null),
      () => app.partialItemUpdateById(id, null, false),
      () => app.updateItem(id, null),
      () => app.updateItemById(id, undefined, true),
      () => app.applyItemsOrder(undefined),
      () => app.applyItemsOrder({}),
      () => app.importItems(null),
      () => app.importItems({}, null),
      () => app.setItems(null),
      () => app.addItem(null),
    ];
    return calls.flatMap((call) => {
      try {
        call();
        return [];
      } catch (error) {
        return [String(error)];
      }
    });
  });
  expect(thrown).toEqual([]);
  expect(await itemCount(page)).toBe(1);
  expect(await problems(page)).toEqual([null]);
  expect(errors).toEqual([]);
});

test("a board holds at most 10,000 items", async ({ page }) => {
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "warning") warnings.push(message.text());
  });
  // A longer list is refused as a whole.
  const imported = await page.evaluate((count) => {
    const app = document.getElementById("app") as any;
    const rects = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `r${i}`,
        type: "rect",
        data: { x1: 5000 + i, y1: 5000, x2: 5001 + i, y2: 5001, options: {} },
      }));
    app.importItems(rects(count + 1));
    const tooMany = app.getItems().length;
    app.importItems(rects(count));
    return { tooMany, full: app.getItems().length };
  }, MAX_ITEMS);
  expect(imported).toEqual({ tooMany: 0, full: MAX_ITEMS });
  expect(
    warnings.some((text) => text.includes(`at most ${MAX_ITEMS} items`))
  ).toBe(true);

  // Drawing on a full board adds nothing, and says why.
  await drawShape(page, "rect", -100, -50, 50, 40);
  expect(await itemCount(page)).toBe(MAX_ITEMS);
  await expect.poll(() => status(page)).toBe("The board is full");
});

test("a blob: picture is only loaded when it holds a PNG, JPEG, GIF or WebP image", async ({
  page,
}) => {
  const statuses = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const png = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), "image/png")
    );
    // An SVG image could take very long to draw.
    const svg = new Blob(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">' +
          '<rect width="4" height="4"/></svg>',
      ],
      { type: "image/svg+xml" }
    );
    const result: Record<string, string> = {};
    for (const [id, blob] of [
      ["png", png],
      ["svg", svg],
    ] as const) {
      const item = app.importItem({
        id,
        type: "picture",
        data: { x1: 0, y1: 0, x2: 4, y2: 4, src: URL.createObjectURL(blob) },
      });
      await item.whenReady();
      result[id] = item.status;
    }
    return result;
  });
  expect(statuses).toEqual({ png: "loaded", svg: "error" });
});

test("a picture too large for peers is stored smaller", async ({ page }) => {
  test.setTimeout(120_000);
  const result = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    const tool = app.getToolInstance("picture");
    tool.setMaxWidth(3000);
    tool.setMaxHeight(3000);
    // Opaque noise: as a PNG, more than 20 MB once in a data URL.
    const size = 2600;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(size, size);
    const words = new Uint32Array(pixels.data.buffer);
    let seed = 2463534242;
    for (let i = 0; i < words.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      words[i] = seed | 0xff000000;
    }
    ctx.putImageData(pixels, 0, 0);
    const png = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), "image/png")
    );
    await tool.insertPicture(
      new File([png], "noise.png", { type: "image/png" })
    );
    const [item] = app.exportItems();
    return {
      original: Math.ceil(png.size / 3) * 4,
      stored: item.data.src.length,
      problem: tool.validateData(item.data),
      width: item.data.x2 - item.data.x1,
      height: item.data.y2 - item.data.y1,
    };
  });
  expect(result.original).toBeGreaterThan(20_000_000);
  expect(result.stored).toBeLessThanOrEqual(20_000_000);
  expect(result.problem).toBeNull();
  // Still shown at the same size, and square.
  expect(result.width).toBeCloseTo(result.height, 5);
});
