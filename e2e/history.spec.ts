import type { Page } from "@playwright/test";
import {
  test,
  openApp,
  drawShape,
  itemCount,
  setTool,
  worldToClient,
  expect,
} from "./helpers";

/**
 * Undo and redo alongside collaborators, whole-item updates applied in place,
 * what reaches peers, and large selections. The cross-tab tests use the
 * demo's BroadcastChannel sync.
 */

const editor = (page: Page) =>
  page.locator("#simple-whiteboard-text-tool-edit-zone");

/** The exported data of an item, or `null` when it is gone. */
const dataOf = (page: Page, id: string) =>
  page.evaluate(
    (itemId) =>
      (document.getElementById("app") as any).getItemById(itemId)?.export()
        .data ?? null,
    id
  );

/** Record the `items-updated` events the board emits from now on. */
const recordItemEvents = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    (window as any).__itemEvents = [];
    app.addEventListener("items-updated", (e: CustomEvent) =>
      (window as any).__itemEvents.push(JSON.parse(JSON.stringify(e.detail)))
    );
  });

const itemEvents = (page: Page) =>
  page.evaluate(() => (window as any).__itemEvents as any[]);

const pressCanvas = async (page: Page, wx: number, wy: number) => {
  const p = await worldToClient(page, wx, wy);
  await page.mouse.click(p.x, p.y);
};

test("undoing a move keeps the words a peer typed, with its editor open", async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);

  // A adds a text and moves it.
  const id: string = await a.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.getToolInstance("text").pasteText("hello", { x: 0, y: 0 });
    return app.getSelectedItemId();
  });
  await expect.poll(() => dataOf(b, id)).not.toBeNull();
  const start = (await dataOf(a, id)).x;
  await a.evaluate((itemId) => {
    const app = document.getElementById("app") as any;
    app.partialItemUpdateById(
      itemId,
      app.getItemById(itemId).relativeMoveOperation(150, 0)
    );
    app.commitHistory();
  }, id);
  await expect
    .poll(async () => (await dataOf(b, id)).x)
    .toBeCloseTo(start + 150);

  // B types into it, and is still typing when A undoes the move.
  await b.evaluate(
    (itemId) => (document.getElementById("app") as any).editItem(itemId),
    id
  );
  await expect(editor(b)).toBeFocused();
  await b.keyboard.press("End");
  await b.keyboard.type(" world");
  await expect
    .poll(async () => (await dataOf(a, id)).content)
    .toBe("hello world");

  await a.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await dataOf(a, id)).toMatchObject({
    x: start,
    content: "hello world",
  });
  await expect.poll(async () => (await dataOf(b, id)).x).toBeCloseTo(start);
  expect((await dataOf(b, id)).content).toBe("hello world");
  // B's editor was never closed under it.
  await expect(editor(b)).toBeFocused();
  await expect(editor(b)).toHaveValue("hello world");
});

test("a text reaches the other tab only once it holds something", async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);
  await recordItemEvents(a);

  // A text opened, then left empty: it never goes out.
  await setTool(a, "text");
  await pressCanvas(a, -100, -100);
  await expect(editor(a)).toBeFocused();
  await a.keyboard.press("Escape");
  await expect.poll(() => itemCount(a)).toBe(0);
  expect(await itemEvents(a)).toEqual([]);

  // Another one, typed into: it goes out with its first character.
  await setTool(a, "text");
  await pressCanvas(a, 100, 100);
  await expect(editor(a)).toBeFocused();
  await a.keyboard.type("hi");
  await expect
    .poll(() =>
      b.evaluate(() =>
        (document.getElementById("app") as any)
          .getItems()
          .map((item: any) => item.export().data.content)
      )
    )
    .toEqual(["hi"]);
  const events = await itemEvents(a);
  expect(events[0]).toMatchObject({
    type: "add",
    item: { data: { content: "h" } },
  });
  expect(events.slice(1).map((e) => e.type)).toEqual(["partial-update"]);
});

test("a tab joining while a text is still empty does not get it", async ({
  context,
}) => {
  const a = await context.newPage();
  await openApp(a);
  await drawShape(a, "rect", -200, -60, -120, 20);
  await setTool(a, "text");
  await pressCanvas(a, 100, 100);
  await expect(editor(a)).toBeFocused();

  // B joins now: it gets the board as the other tabs know it.
  const b = await context.newPage();
  await openApp(b);
  await expect.poll(() => itemCount(b)).toBe(1);
  const contents = (page: Page) =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => item.export().data.content ?? item.getType())
    );

  // Left empty, the text goes from A only, and B never had it.
  await a.keyboard.press("Escape");
  await expect.poll(() => itemCount(a)).toBe(1);
  expect(await contents(b)).toEqual(["rect"]);

  // Typed into, a text reaches B as usual.
  await setTool(a, "text");
  await pressCanvas(a, 100, 100);
  await expect(editor(a)).toBeFocused();
  await a.keyboard.type("hi");
  await expect.poll(() => contents(b)).toEqual(["rect", "hi"]);
});

test("dragging several items sends a partial-update for each, mirrored in the other tab", async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);
  await drawShape(a, "rect", -200, -60, -100, 40);
  await drawShape(a, "rect", 50, -60, 150, 40);
  await expect.poll(() => itemCount(b)).toBe(2);

  await setTool(a, "pointer");
  await a.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.setSelectedItemIds(app.getItems().map((item: any) => item.getId()));
  });
  await recordItemEvents(a);
  const from = await worldToClient(a, -150, -10);
  await a.mouse.move(from.x, from.y);
  await a.mouse.down();
  await a.mouse.move(from.x + 40, from.y + 20, { steps: 4 });
  await a.mouse.up();

  const events = await itemEvents(a);
  expect(events.length).toBeGreaterThan(0);
  // The same events as ever, so any collaboration layer keeps up.
  expect(events.every((e) => e.type === "partial-update")).toBe(true);
  expect(new Set(events.map((e) => e.itemId)).size).toBe(2);
  const boxes = (page: Page) =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => item.getBoundingBox())
    );
  const moved = await boxes(a);
  await expect.poll(() => boxes(b)).toEqual(moved);
});

test("undoing a picture's move keeps the same, loaded picture", async ({
  page,
}) => {
  await openApp(page);
  // A 1x1 PNG.
  const src =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await page.evaluate(async (src) => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "p", type: "picture", data: { x1: 0, y1: 0, x2: 80, y2: 80, src } },
    ]);
    const picture = app.getItemById("p");
    await picture.whenReady();
    (window as any).__picture = picture;
    app.partialItemUpdateById("p", picture.relativeMoveOperation(100, 0));
    app.commitHistory();
  }, src);
  await recordItemEvents(page);
  await page.evaluate(() => (document.getElementById("app") as any).undo());

  expect((await dataOf(page, "p")).x1).toBe(0);
  expect(
    await page.evaluate(
      () =>
        (document.getElementById("app") as any).getItemById("p") ===
        (window as any).__picture
    )
  ).toBe(true);
  // Only the position went out, not the picture again.
  expect(await itemEvents(page)).toEqual([
    { type: "partial-update", itemId: "p", updates: { x1: 0, x2: 80 } },
  ]);
});

test("clearing an empty board records nothing; in a batch, reorder and clear are one step", async ({
  page,
}) => {
  await openApp(page);
  await recordItemEvents(page);
  await page.evaluate(() =>
    (document.getElementById("app") as any).clearWhiteboard()
  );
  expect(await itemEvents(page)).toEqual([]);
  expect(
    await page.evaluate(() => (document.getElementById("app") as any).canUndo())
  ).toBe(false);

  await drawShape(page, "rect", -200, -60, -100, 40);
  await drawShape(page, "rect", 50, -60, 150, 40);
  const order = () =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => item.getId())
    );
  const before = await order();
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.batch(() => {
      app.bringItemToFront(app.getItems()[0].getId());
      app.clearWhiteboard();
    });
  });
  expect(await itemCount(page)).toBe(0);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await order()).toEqual(before);
});

test("undo, redo and duplicate wait for a drag to end; so does a paste", async ({
  page,
}) => {
  await openApp(page);
  await drawShape(page, "rect", -100, -50, 0, 50);
  await setTool(page, "pointer");
  const id: string = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const itemId = app.getItems()[0].getId();
    app.setSelectedItemIds([itemId]);
    return itemId;
  });
  await page.keyboard.press("ControlOrMeta+c");
  const start = (await dataOf(page, id)).x1;

  const from = await worldToClient(page, -50, 0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y, { steps: 3 });
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+d");
  await page.keyboard.press("ControlOrMeta+v");
  await page.mouse.move(from.x + 80, from.y, { steps: 2 });
  // Still one item, still following the pointer.
  expect(await itemCount(page)).toBe(1);
  expect((await dataOf(page, id)).x1).toBeGreaterThan(start + 40);
  await page.mouse.up();

  // The paste lands once the drag is over, as a step of its own.
  await expect.poll(() => itemCount(page)).toBe(2);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await itemCount(page)).toBe(1);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect((await dataOf(page, id)).x1).toBeCloseTo(start);
});

test("an empty text is not pasted, and resetWhiteboard is not undone", async ({
  page,
}) => {
  await openApp(page);
  const pasted = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "t",
        type: "text",
        data: { x: 0, y: 0, content: " ", options: { fontSize: 20 } },
      },
    ]);
    app.setSelectedItemIds(["t"]);
    return [app.copySelection(), app.paste()];
  });
  expect(pasted).toEqual([1, []]);

  await drawShape(page, "rect", -100, -50, 0, 50);
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.resetWhiteboard();
    app.undo();
  });
  expect(await itemCount(page)).toBe(0);
});

test("selected items out of view are not drawn, unless selected alone", async ({
  page,
}) => {
  await openApp(page);
  const draws = (selected: string[]) =>
    page.evaluate(async (ids) => {
      const app = document.getElementById("app") as any;
      const far = app.getItemById("far");
      let count = 0;
      const draw = far.draw;
      far.draw = function (...args: unknown[]) {
        count++;
        return draw.apply(this, args);
      };
      app.setSelectedItemIds(ids);
      app.draw();
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      far.draw = draw;
      return count;
    }, selected);
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "near",
        type: "rect",
        data: { x1: 0, y1: 0, x2: 50, y2: 50, options: {} },
      },
      {
        id: "far",
        type: "rect",
        data: { x1: 90000, y1: 0, x2: 90050, y2: 50, options: {} },
      },
    ]);
  });
  expect(await draws(["near", "far"])).toBe(0);
  expect(await draws(["far"])).toBeGreaterThan(0);
});

test("deleting and undoing thousands of selected items stays quick", async ({
  page,
}) => {
  await openApp(page);
  const timings = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems(
      Array.from({ length: 2000 }, (_, i) => ({
        id: `r${i}`,
        type: "rect",
        data: { x1: i, y1: 0, x2: i + 10, y2: 10, options: {} },
      }))
    );
    // What the board itself costs: the demo's own listeners (logging, and
    // sending each event to other tabs) are kept out.
    window.addEventListener(
      "items-updated",
      (e) => e.stopImmediatePropagation(),
      true
    );
    const time = (run: () => void) => {
      const start = performance.now();
      run();
      return performance.now() - start;
    };
    app.setSelectedItemIds(app.getItems().map((item: any) => item.getId()));
    const remove = time(() =>
      app.removeItemsByIds(app.getSelectedItemIds(), true)
    );
    const undo = time(() => app.undo());
    return { remove, undo, count: app.getItems().length };
  });
  expect(timings.count).toBe(2000);
  // Seconds each before; tens of milliseconds now. Generous for slow machines.
  expect(timings.remove).toBeLessThan(500);
  expect(timings.undo).toBeLessThan(500);
});
