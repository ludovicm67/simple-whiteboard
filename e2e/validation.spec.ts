import { test } from "@playwright/test";
import { openApp, drawShape, setTool, worldToClient, itemCount, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** A tiny PNG (1×1 pixel), as a `data:` URL. */
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** Collect uncaught page errors, which must never happen. */
const pageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("everything the tools make passes their checks and survives a round trip", async ({
  page,
}) => {
  const errors = pageErrors(page);

  // One item of each kind, made with the real tools, with their widest settings.
  await drawShape(page, "rect", -300, -200, -200, -120, {
    strokeWidth: 50,
    fill: "#ffc9c9",
  });
  await drawShape(page, "circle", -150, -200, -60, -120, { strokeWidth: 50 });
  await drawShape(page, "line", -40, -200, 40, -120, { strokeWidth: 50 });
  await drawShape(page, "arrow", 60, -200, 160, -120, { strokeWidth: 50 });
  await drawShape(page, "pen", -300, -60, -180, 0, { size: 50 });

  await setTool(page, "text");
  const t = await worldToClient(page, -120, -40);
  await page.mouse.click(t.x, t.y);
  const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
  await editor.waitFor({ state: "visible" });
  await editor.fill("hello\nworld");

  await setTool(page, "sticky");
  const s = await worldToClient(page, 80, 0);
  await page.mouse.click(s.x, s.y);

  await page.evaluate((src) => {
    (document.getElementById("app") as any).importItem({
      id: "picture",
      type: "picture",
      data: { x1: 200, y1: 40, x2: 260, y2: 100, src },
    });
  }, PIXEL);

  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const exported = app.exportItems();
    const refused = exported
      .map((item: any) => [
        item.type,
        app.getToolInstance(item.type).validateData(item.data),
      ])
      .filter(([, error]: [string, string | null]) => error !== null);
    app.importItems(JSON.parse(JSON.stringify(exported)));
    return {
      types: exported.map((item: any) => item.type),
      refused,
      same:
        JSON.stringify(app.exportItems()) === JSON.stringify(exported),
    };
  });

  expect(result.types).toEqual([
    "rect",
    "circle",
    "line",
    "arrow",
    "pen",
    "text",
    "sticky",
    "picture",
  ]);
  expect(result.refused).toEqual([]);
  expect(result.same).toBe(true);
  expect(errors).toEqual([]);
});

test("malformed items from a peer are refused, and the board keeps working", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const logged: string[] = [];
  page.on("console", (m) => m.type() === "error" && logged.push(m.text()));

  const imported = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const rect = (data: object) => ({
      x1: 0,
      y1: 0,
      x2: 10,
      y2: 10,
      options: { stroke: "#000" },
      ...data,
    });
    const items = [
      { id: "string-coordinate", type: "rect", data: rect({ x1: "0" }) },
      { id: "infinite", type: "rect", data: rect({ x2: Infinity }) },
      {
        id: "huge-filled",
        type: "rect",
        data: rect({ x2: 1e9, y2: 1e9, options: { fill: "#000" } }),
      },
      { id: "no-options", type: "line", data: { x1: 0, y1: 0, x2: 1, y2: 1 } },
      { id: "wild-curves", type: "circle", data: { x: 0, y: 0, diameter: 10, options: { curveStepCount: 1e7 } } },
      { id: "path-not-array", type: "pen", data: { path: "M0 0", options: { size: 4 } } },
      { id: "bad-point", type: "pen", data: { path: [{ x: 0 }], options: { size: 4 } } },
      { id: "content-not-string", type: "text", data: { x: 0, y: 0, content: 42, options: { fontSize: 16 } } },
      { id: "no-font-size", type: "sticky", data: { x1: 0, y1: 0, x2: 9, y2: 9, content: "" } },
      { id: "src-not-string", type: "picture", data: { x1: 0, y1: 0, x2: 9, y2: 9, src: 42 } },
    ];
    return items.map((item) => [item.id, app.importItem(item) !== null]);
  });

  expect(imported.filter(([, kept]) => kept)).toEqual([]);
  expect(await itemCount(page)).toBe(0);
  // Each refusal says which item and which field.
  expect(logged.some((m) => /Invalid rect item "string-coordinate": data\.x1/.test(m))).toBe(true);
  expect(logged.some((m) => /Invalid pen item "bad-point": data\.path\[0\]\.y/.test(m))).toBe(true);

  // The board still draws.
  await drawShape(page, "rect", -100, -50, 0, 50);
  expect(await itemCount(page)).toBe(1);
  expect(errors).toEqual([]);
});

test("a peer's partial update is refused when it would break the item", async ({
  page,
}) => {
  await drawShape(page, "rect", -100, -50, 0, 50);
  const x2 = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const id = app.getItems()[0].getId();
    const read = () => app.getItemById(id).export().data.x2;
    const before = read();
    app.partialItemUpdateById(id, { x2: Infinity }, false);
    app.partialItemUpdateById(id, { options: { strokeWidth: "wide" } }, false);
    const afterBad = read();
    app.partialItemUpdateById(id, { x2: 80 }, false);
    return { before, afterBad, afterGood: read() };
  });
  expect(x2.afterBad).toBe(x2.before);
  expect(x2.afterGood).toBe(80);
});
