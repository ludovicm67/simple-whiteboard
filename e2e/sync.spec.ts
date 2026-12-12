import { test } from "@playwright/test";
import { openApp, drawShape, itemTypes, itemCount, expect } from "./helpers";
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

  // A third tab joins: both open tabs answer it, and neither loses anything.
  const c = await context.newPage();
  await openApp(c);
  await expect.poll(() => itemTypes(c)).toEqual(["rect"]);

  expect(await canUndo(a)).toBe(true);
  await undo(a);
  await expect.poll(() => itemCount(b)).toBe(0);
  await expect.poll(() => itemCount(c)).toBe(0);
});
