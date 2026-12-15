import { test, openApp, drawShape, worldToClient, expect } from "./helpers";
import type { Page } from "@playwright/test";

/**
 * Lines and arrows bend: dragging the handle in the middle of a piece adds a
 * bend there, a double-click adds one on the line or takes one away, and the
 * Curve field of the options panel bows the line without a pointer.
 */

const segment = (id: string, type: "line" | "arrow", extra: object = {}) => ({
  id,
  type,
  data: {
    x1: -150,
    y1: 0,
    x2: 150,
    y2: 0,
    options: { strokeWidth: 2 },
    ...extra,
  },
});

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

const data = (page: Page, id = "l") =>
  page.evaluate(
    (id) =>
      (document.getElementById("app") as any).getItemById(id)?.export().data,
    id
  );

const call = (page: Page, method: "undo" | "redo") =>
  page.evaluate((m) => (document.getElementById("app") as any)[m](), method);

const drag = async (
  page: Page,
  from: [number, number],
  to: [number, number]
) => {
  const a = await worldToClient(page, ...from);
  const b = await worldToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
};

const dblclick = async (page: Page, at: [number, number]) => {
  const p = await worldToClient(page, ...at);
  await page.mouse.dblclick(p.x, p.y);
};

/** Round the points, to compare them. */
const rounded = (points: { x: number; y: number }[] | undefined) =>
  points?.map(({ x, y }) => ({ x: Math.round(x) + 0, y: Math.round(y) + 0 }));

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

for (const type of ["line", "arrow"] as const) {
  test(`dragging the middle of a ${type} bends it, in one undo step`, async ({
    page,
  }) => {
    await load(page, [segment("l", type)], ["l"]);
    await drag(page, [0, 0], [0, -80]);

    const bent = await data(page);
    expect(rounded(bent.points)).toEqual([{ x: 0, y: -80 }]);
    expect(bent).toMatchObject({ x1: -150, y1: 0, x2: 150, y2: 0 });

    // The bent line is where it is drawn: hit at its new middle, not its old one.
    const hits = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      return [app.getItemAt(0, -80)?.getId(), app.getItemAt(0, 0)?.getId()];
    });
    expect(hits).toEqual(["l", undefined]);
    const bounds = await page.evaluate(() =>
      (document.getElementById("app") as any).getItemById("l").getBounds()
    );
    expect(bounds.y).toBeLessThanOrEqual(-80);

    // Dragging the new bend on moves it, rather than adding another.
    await drag(page, [0, -80], [40, -100]);
    expect(rounded((await data(page)).points)).toEqual([{ x: 40, y: -100 }]);

    await call(page, "undo");
    expect(rounded((await data(page)).points)).toEqual([{ x: 0, y: -80 }]);
    await call(page, "undo");
    expect((await data(page)).points).toBeUndefined();
    await call(page, "redo");
    expect(rounded((await data(page)).points)).toEqual([{ x: 0, y: -80 }]);
  });
}

test("a double-click adds a bend on the line, and takes one away", async ({
  page,
}) => {
  await load(page, [segment("l", "line")]);

  // On a line that is not selected yet: it gets selected, with a new bend.
  await dblclick(page, [-75, 0]);
  expect(rounded((await data(page)).points)).toEqual([{ x: -75, y: 0 }]);
  expect(
    await page.evaluate(() =>
      (document.getElementById("app") as any).getSelectedItemIds()
    )
  ).toEqual(["l"]);

  // The new bend is a handle like the others.
  await drag(page, [-75, 0], [-75, 60]);
  expect(rounded((await data(page)).points)).toEqual([{ x: -75, y: 60 }]);

  // Another one, on the curve after it: the bends stay in order.
  const on = await page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItemById("l")
      .getResizeHandles()
      .find((handle: any) => handle.name === "add-1")
  );
  await dblclick(page, [on.x, on.y]);
  const two = rounded((await data(page)).points)!;
  expect(two).toEqual([{ x: -75, y: 60 }, ...rounded([on])!]);

  // A double-click on a bend takes it away.
  await dblclick(page, [-75, 60]);
  expect(rounded((await data(page)).points)).toEqual([two[1]]);

  // Each was its own undo step.
  await call(page, "undo");
  expect(rounded((await data(page)).points)).toEqual(two);

  // Not near the line, nothing changes.
  await dblclick(page, [0, -200]);
  expect(rounded((await data(page)).points)).toEqual(two);
});

test("the Curve field bows the selected line, and straightens it", async ({
  page,
}) => {
  await load(page, [segment("l", "arrow")], ["l"]);
  const slider = page
    .locator("simple-whiteboard .tools-options")
    .getByRole("slider", { name: "Curve" });
  await expect(slider).toHaveValue("0");

  // With the keyboard, as well.
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  expect(rounded((await data(page)).points)).toEqual([{ x: 0, y: 8 }]);

  await slider.evaluate((input: HTMLInputElement) => {
    input.value = "-50";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(rounded((await data(page)).points)).toEqual([{ x: 0, y: -75 }]);
  await expect(slider).toHaveValue("-50");

  await slider.evaluate((input: HTMLInputElement) => {
    input.value = "0";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect((await data(page)).points).toBeUndefined();

  // A dragged bend shows in the field too.
  await drag(page, [0, 0], [0, 150]);
  await expect(slider).toHaveValue("100");
});

test("the Curve field keeps every bend, and the shape they make", async ({
  page,
}) => {
  // Two bends: 60 above the line, then 30 below it (half as far).
  const bends = [
    { x: -75, y: -60 },
    { x: 75, y: 30 },
  ];
  await load(page, [segment("l", "line", { points: bends })], ["l"]);
  const slider = page
    .locator("simple-whiteboard .tools-options")
    .getByRole("slider", { name: "Curve" });
  // The farthest bend counts: 60 of half the length (150), upwards.
  await expect(slider).toHaveValue("-40");
  const set = (value: number) =>
    slider.evaluate((input: HTMLInputElement, v) => {
      input.value = String(v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);

  await slider.focus();
  // Twice as bent: both bends, twice as far, where they were along the line.
  await set(-80);
  expect(rounded((await data(page)).points)).toEqual([
    { x: -75, y: -120 },
    { x: 75, y: 60 },
  ]);
  // Flat: the bends stay, on the line.
  await set(0);
  expect(rounded((await data(page)).points)).toEqual([
    { x: -75, y: 0 },
    { x: 75, y: 0 },
  ]);
  // And back: the same shape again, the other way round.
  await set(40);
  expect(rounded((await data(page)).points)).toEqual([
    { x: -75, y: 60 },
    { x: 75, y: -30 },
  ]);

  // Once the field is left, bends that lie flat are lifted into an arc.
  await set(0);
  await slider.blur();
  await slider.focus();
  await set(100);
  const arc = rounded((await data(page)).points)!;
  expect(arc.map(({ x }) => x)).toEqual([-75, 75]);
  // Halfway to each end: three quarters of the way up, on the same side.
  expect(arc.map(({ y }) => y)).toEqual([113, 113]);
  await expect(slider).toHaveValue("75");

  // A drag between two moves of the field is kept: the field bends that.
  await drag(page, [75, 113], [75, 0]);
  await set(50);
  const after = rounded((await data(page)).points)!;
  expect(after[1].y).toBe(0);
  expect(after[0].y).toBe(75);

  // One undo step per move.
  await call(page, "undo");
  expect(rounded((await data(page)).points)![0].y).toBe(113);
});

test("bends follow the line when it is moved, turned or resized", async ({
  page,
}) => {
  const bend = [{ x: 0, y: -60 }];
  await load(page, [segment("l", "line", { points: bend })]);
  const result = await page.evaluate(() => {
    const item = (document.getElementById("app") as any).getItemById("l");
    return {
      moved: item.relativeMoveOperation(10, 20),
      turned: item.rotateOperation(90, { x: 0, y: 0 }),
      resized: item.resizeToBox({
        ...item.getBounds(),
        width: item.getBounds().width * 2,
      }),
    };
  });
  expect(result.moved).toMatchObject({
    x1: -140,
    y1: 20,
    points: [{ x: 10, y: -40 }],
  });
  expect(rounded(result.turned.points)).toEqual([{ x: 60, y: 0 }]);
  expect(rounded([{ x: result.turned.x1, y: result.turned.y1 }])).toEqual([
    { x: 0, y: -150 },
  ]);
  // Twice as wide, from the same left side: the bend stays in the middle.
  const { x1, x2, points } = result.resized;
  expect(Math.round(points[0].x)).toBe(Math.round((x1 + x2) / 2));
  expect(Math.round(points[0].y)).toBe(-60);
});

test("bends survive an export and are checked when they come in", async ({
  page,
}) => {
  const bends = [
    { x: -50, y: -40 },
    { x: 50, y: 40 },
  ];
  await load(page, [segment("l", "arrow", { points: bends })]);
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const exported = app.exportItems();
    app.removeItemById("l", true);
    app.importItems(JSON.parse(JSON.stringify(exported)));
    const tool = app.getToolInstance("arrow");
    const many = Array.from({ length: 101 }, (_, i) => ({ x: i, y: 0 }));
    const base = { x1: 0, y1: 0, x2: 1, y2: 1, options: {} };
    return {
      points: app.getItemById("l").export().data.points,
      ok: tool.validateData({ ...base, points: many.slice(1) }),
      tooMany: tool.validateData({ ...base, points: many }),
      broken: tool.validateData({ ...base, points: [{ x: "1", y: 0 }] }),
    };
  });
  expect(result.points).toEqual(bends);
  expect(result.ok).toBeNull();
  expect(result.tooMany).not.toBeNull();
  expect(result.broken).not.toBeNull();
});

test("a bend made in one tab shows in the other", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await openApp(a);
  await openApp(b);
  // Drawn in A, sent to B.
  await drawShape(a, "line", -150, 0, 150, 0);
  const id = await a.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.setCurrentTool("pointer");
    const id = app.getItems()[0].getId();
    app.setSelectedItemId(id);
    return id;
  });
  await expect.poll(() => data(b, id)).toBeTruthy();

  await drag(a, [0, 0], [0, -80]);
  const bent = (await data(a, id)).points;
  expect(bent).toHaveLength(1);
  await expect.poll(async () => (await data(b, id))?.points).toEqual(bent);

  await dblclick(a, [bent[0].x, bent[0].y]);
  await expect.poll(async () => (await data(b, id))?.points ?? null).toBeNull();
});
