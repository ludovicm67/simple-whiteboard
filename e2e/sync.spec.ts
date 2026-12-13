import { test } from "@playwright/test";
import {
  openApp,
  drawShape,
  itemTypes,
  itemCount,
  setTool,
  worldToClient,
  expect,
} from "./helpers";
import type { Page } from "@playwright/test";

const idsOf = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getItems().map((i: any) => i.getId())
  );

test("two tabs stay in sync over the BroadcastChannel", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);

  // 1. Adds propagate A -> B.
  await drawShape(a, "rect", -200, -60, -80, 40);
  await drawShape(a, "arrow", 40, 80, 200, -40, { strokeWidth: 3 });
  await expect.poll(() => itemTypes(b)).toEqual(["rect", "arrow"]);

  // 2. Reorder propagates.
  const rectId = (await idsOf(a))[0];
  await a.evaluate((id) => {
    (document.getElementById("app") as any).bringItemToFront(id, true);
  }, rectId);
  await expect.poll(async () => (await idsOf(b)).at(-1)).toBe(rectId);

  // 3. Removal propagates.
  await a.evaluate((id) => {
    (document.getElementById("app") as any).removeItemById(id, true);
  }, rectId);
  await expect.poll(() => itemCount(b)).toBe(1);
  expect(await itemTypes(b)).toEqual(["arrow"]);
});

test("a tab joining later receives the existing board", async ({ context }) => {
  const a = await context.newPage();
  await openApp(a);
  await drawShape(a, "rect", -120, -40, 20, 60);

  // A second tab opens after content already exists -> it should sync on join.
  const b = await context.newPage();
  await openApp(b);
  await expect.poll(() => itemTypes(b)).toEqual(["rect"]);
});

const canUndo = (page: Page) =>
  page.evaluate(() => (document.getElementById("app") as any).canUndo());
const undo = (page: Page) =>
  page.evaluate(() => (document.getElementById("app") as any).undo());
const bbox = (page: Page, id: string) =>
  page.evaluate(
    (itemId) =>
      (document.getElementById("app") as any).getItemById(itemId).getBoundingBox(),
    id
  );

test("undo only reverts the tab's own changes, in every tab", async ({
  context,
}) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);

  await drawShape(a, "rect", -200, -60, -80, 40);
  await expect.poll(() => itemTypes(b)).toEqual(["rect"]);
  await drawShape(b, "circle", 40, -40, 140, 60);
  await expect.poll(() => itemTypes(a)).toEqual(["rect", "circle"]);

  // A undoes its rectangle: B's circle stays, in both tabs.
  await undo(a);
  expect(await itemTypes(a)).toEqual(["circle"]);
  await expect.poll(() => itemTypes(b)).toEqual(["circle"]);

  // B still has its own step to undo.
  expect(await canUndo(b)).toBe(true);
  await undo(b);
  expect(await itemCount(b)).toBe(0);
  await expect.poll(() => itemCount(a)).toBe(0);
});

test("undoing a move is mirrored in the other tab", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);

  await drawShape(a, "rect", -100, -50, 0, 50);
  await expect.poll(() => itemCount(b)).toBe(1);
  const id = (await idsOf(a))[0];
  const start = await bbox(a, id);

  await a.evaluate((itemId) => {
    const app = document.getElementById("app") as any;
    app.partialItemUpdateById(itemId, app.getItemById(itemId).relativeMoveOperation(150, 0));
    app.commitHistory();
  }, id);
  await expect.poll(async () => (await bbox(b, id)).x).toBeCloseTo(start.x + 150, 0);

  await undo(a);
  await expect.poll(async () => (await bbox(b, id)).x).toBeCloseTo(start.x, 0);
});

test("opening another tab keeps the undo history of the open ones", async ({
  context,
}) => {
  const a = await context.newPage();
  await openApp(a);
  await drawShape(a, "rect", -120, -40, 20, 60);
  const b = await context.newPage();
  await openApp(b);
  await expect.poll(() => itemTypes(b)).toEqual(["rect"]);

  // A third tab joins: neither open tab loses anything.
  const c = await context.newPage();
  await openApp(c);
  await expect.poll(() => itemTypes(c)).toEqual(["rect"]);

  expect(await canUndo(a)).toBe(true);
  await undo(a);
  await expect.poll(() => itemCount(b)).toBe(0);
  await expect.poll(() => itemCount(c)).toBe(0);
});

/**
 * Record the messages a page receives on its BroadcastChannels, and hold back
 * the `sync` (the board sent to a joining tab) while `__holdSync` is set,
 * until the test calls `__releaseSync()`.
 */
const spyOnChannel = (page: Page, holdSync = false) =>
  page.addInitScript((hold) => {
    const w = window as any;
    w.__received = [];
    w.__holdSync = hold;
    const Native = BroadcastChannel;
    w.BroadcastChannel = class extends Native {
      constructor(name: string) {
        super(name);
        this.addEventListener("message", (e) => w.__received.push(e.data?.type));
      }
      set onmessage(handler: (e: MessageEvent) => void) {
        super.onmessage = (e: MessageEvent) => {
          if (e.data?.type === "sync" && w.__holdSync) {
            w.__releaseSync = () => handler.call(this, e);
            return;
          }
          handler.call(this, e);
        };
      }
    };
  }, holdSync);

const received = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as any).__received.filter((r: string) => r === t).length,
    type
  );

test("changes made while a tab waits for the board are not lost", async ({
  context,
}) => {
  const a = await context.newPage();
  await openApp(a);
  await drawShape(a, "rect", -200, -60, -80, 40);

  // B joins, and its board is held back while A draws again.
  const b = await context.newPage();
  await spyOnChannel(b, true);
  await openApp(b);
  await expect
    .poll(() => b.evaluate(() => typeof (window as any).__releaseSync))
    .toBe("function");
  await drawShape(a, "circle", 40, -40, 140, 60);
  await expect.poll(() => received(b, "item-add")).toBe(1);

  // The board arrives without the circle: B keeps it anyway.
  await b.evaluate(() => (window as any).__releaseSync());
  await expect.poll(() => itemTypes(b)).toEqual(["rect", "circle"]);
});

test("a single tab sends its board to a tab that joins", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await drawShape(a, "rect", -200, -60, -80, 40);
  await openApp(b);
  await expect.poll(() => itemTypes(b)).toEqual(["rect"]);

  const c = await context.newPage();
  await spyOnChannel(c);
  await openApp(c);
  await expect.poll(() => itemTypes(c)).toEqual(["rect"]);

  // Both open tabs saw the join; messages from one tab arrive in order, so
  // once their later changes have reached C, so would a board sent by either.
  await drawShape(a, "circle", 40, -40, 140, 60);
  await drawShape(b, "line", -100, 100, 100, 120);
  await expect.poll(() => itemTypes(c)).toEqual(["rect", "circle", "line"]);
  expect(await received(c, "sync")).toBe(1);
});

test("a text left blank goes away when its tab closes", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);
  const contents = (page: Page) =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .exportItems()
        .map((i: any) => i.data.content)
    );

  // A starts a text, then empties it again while still writing.
  await setTool(a, "text");
  const p = await worldToClient(a, 0, 0);
  await a.mouse.click(p.x, p.y);
  const editor = a.locator("#simple-whiteboard-text-tool-edit-zone");
  await expect(editor).toBeFocused();
  await a.keyboard.type("x");
  await expect.poll(() => contents(b)).toEqual(["x"]);
  await a.keyboard.press("Backspace");
  await expect.poll(() => contents(b)).toEqual([""]);

  // A goes away mid-edit: B does not keep an empty box.
  await a.goto("about:blank");
  await expect.poll(() => itemCount(b)).toBe(0);
});

test("the page logs board events only with ?debug", async ({ page }) => {
  const logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  await openApp(page);
  await drawShape(page, "rect", -100, -50, 0, 50);
  await expect.poll(() => itemCount(page)).toBe(1);
  expect(logs.filter((l) => l.includes("Items updated"))).toEqual([]);

  await openApp(page, "/app.html?debug");
  await drawShape(page, "rect", -100, -50, 0, 50);
  await expect
    .poll(() => logs.filter((l) => l.includes("Items updated")).length)
    .toBeGreaterThan(0);
});
