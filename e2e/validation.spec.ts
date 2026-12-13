import { test, openApp, drawShape, setTool, worldToClient, itemCount, expect } from "./helpers";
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
      // Lines and arrows turn by moving their ends: never with a rotation.
      { id: "turned-line", type: "line", data: { ...rect({}), rotation: 90 } },
      { id: "turned-arrow", type: "arrow", data: { ...rect({}), rotation: 45 } },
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

test("a fill that would take millions of operations is drawn cheaply", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const took = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    const start = performance.now();
    for (const [id, fillStyle] of [
      ["dots", "dots"],
      ["zigzag", "zigzag"],
      ["tiny-gap", "cross-hatch"],
    ]) {
      app.importItem({
        id,
        type: "rect",
        data: {
          x1: -1500,
          y1: -1500,
          x2: 1500,
          y2: 1500,
          options: { fill: "#000", fillStyle, hachureGap: 0.01 },
        },
      });
    }
    app.draw();
    await new Promise((r) => requestAnimationFrame(r));
    return performance.now() - start;
  });
  // Kept, and drawn in well under a second (it used to take gigabytes).
  expect(await itemCount(page)).toBe(3);
  expect(took).toBeLessThan(2000);
  expect(errors).toEqual([]);
});

test("unknown option keys are not kept", async ({ page }) => {
  const options = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const extra = { nested: { deeper: [1, 2, 3] } };
    app.importItems([
      { id: "p", type: "pen", data: { path: [{ x: 0, y: 0 }, { x: 9, y: 9 }], options: { size: 4, color: "#000", extra } } },
      { id: "t", type: "text", data: { x: 0, y: 0, content: "hi", options: { fontSize: 16, extra } } },
    ]);
    return ["p", "t"].map((id) => app.getItemById(id).export().data.options);
  });
  expect(options).toEqual([
    { size: 4, color: "#000" },
    { fontFamily: "sans-serif", color: "#000000", fontSize: 16 },
  ]);
});

test("items without colours are drawn and edited, light or dark", async ({
  page,
}) => {
  const errors = pageErrors(page);
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const ids = ["s", "p", "e", "t"];
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const path = [{ x: 0, y: 0 }, { x: 40, y: 40 }];
    app.importItems([
      { id: "s", type: "sticky", data: { x1: -300, y1: -60, x2: -180, y2: 60, content: "Note", fontSize: 16 } },
      { id: "p", type: "pen", data: { path, options: { size: 4 } } },
      { id: "e", type: "eraser", data: { path, options: { size: 4 } } },
      { id: "t", type: "text", data: { x: 100, y: 0, content: "hi", options: { fontSize: 16 } } },
    ]);
    app.setCurrentTool("pointer");
  });
  const panel = page.locator("simple-whiteboard").locator(".tools-options");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.getElementById("app")!.setAttribute("theme", theme);
    }, theme);
    for (const id of ids) {
      await page.evaluate(
        (id) => (document.getElementById("app") as any).setSelectedItemId(id),
        id
      );
      await expect(panel).toBeVisible();
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => r(null)))
      );
    }
  }
  expect(errors).toEqual([]);
});

test("extra keys on a pen's points are not kept", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    // Deep enough to make cloning the data throw, were it kept.
    let deep: object = {};
    for (let i = 0; i < 20000; i++) {
      deep = { deep };
    }
    app.importItems([
      { id: "p", type: "pen", data: { path: [{ x: 0, y: 0, deep }, { x: 9, y: 9 }], options: { size: 4 } } },
      { id: "e", type: "eraser", data: { path: [{ x: 0, y: 0, deep }, { x: 9, y: 9 }], options: { size: 4 } } },
    ]);
    const items = app.exportItems();
    structuredClone(items);
    return items.map((item: any) => item.data.path);
  });
  expect(result).toEqual([
    [{ x: 0, y: 0 }, { x: 9, y: 9 }],
    [{ x: 0, y: 0 }, { x: 9, y: 9 }],
  ]);
});

test("shapes keep only the drawing options that are checked", async ({
  page,
}) => {
  const options = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const options = {
      stroke: "#000000",
      strokeWidth: 2,
      strokeLineDash: [0.01, 0.01],
      fillLineDash: [0.01, 0.01],
      fixedDecimalPlaceDigits: 101,
    };
    app.importItems([
      { id: "r", type: "rect", data: { x1: -1e5, y1: 0, x2: 1e5, y2: 10, options } },
      { id: "c", type: "circle", data: { x: 0, y: 0, diameter: 100, options } },
    ]);
    return app.exportItems().map((item: any) => item.data.options);
  });
  for (const kept of options) {
    expect(kept).toEqual({ stroke: "#000000", strokeWidth: 2 });
  }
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

test("a sticky note with a huge paragraph is drawn quickly", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const elapsed = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "s",
        type: "sticky",
        data: { x1: -1e6, y1: -1e6, x2: 1e6, y2: 1e6, content: "a ".repeat(50000), fontSize: 20 },
      },
    ]);
    const start = performance.now();
    for (let i = 0; i < 3; i++) {
      app.draw();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    return performance.now() - start;
  });
  // Measuring the growing line took minutes; now it is a fraction of a second.
  expect(elapsed).toBeLessThan(3000);
  expect(errors).toEqual([]);
});

test("a stroke without points is refused, so boxes stay finite", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const error = console.error;
    console.error = () => {};
    try {
      app.importItems([
        { id: "p", type: "pen", data: { path: [], options: { size: 4 } } },
        { id: "e", type: "eraser", data: { path: [], options: { size: 4 } } },
        { id: "r", type: "rect", data: { x1: 0, y1: 0, x2: 10, y2: 10, options: {} } },
      ]);
    } finally {
      console.error = error;
    }
    return app.getItems().map((item: any) => item.getId());
  });
  expect(result).toEqual(["r"]);
});

test("a stroke zigzagging so much that filling it would freeze is refused", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const error = console.error;
    console.error = () => {};
    const zigzag = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        x: -500 + (i * 1000) / count,
        y: i % 2 ? 1e6 : -1e6,
      }));
    const options = { size: 4, streamline: 0, smoothing: 0, thinning: 0 };
    try {
      app.importItems([
        { id: "p", type: "pen", data: { path: zigzag(20000), options } },
        { id: "e", type: "eraser", data: { path: zigzag(20000), options } },
        { id: "ok", type: "pen", data: { path: zigzag(200), options } },
      ]);
    } finally {
      console.error = error;
    }
    return app.getItems().map((item: any) => item.getId());
  });
  expect(result).toEqual(["ok"]);
});

test("a stroke whose round corners would pile up is refused, however small", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const error = console.error;
    console.error = () => {};
    // Back and forth within 2 units: the points cross no line the points
    // check looks at, but each sharp turn adds a round cap to the outline.
    const tiny = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        x: i * 0.001,
        y: i % 2 ? 1.9 : 0,
      }));
    const sharp = { size: 16, streamline: 0, smoothing: 0, thinning: 0 };
    const started = performance.now();
    try {
      app.importItems([
        { id: "p", type: "pen", data: { path: tiny(20000), options: sharp } },
        {
          id: "e",
          type: "eraser",
          data: { path: tiny(5000), options: { ...sharp, size: 50 } },
        },
        {
          id: "dot",
          type: "pen",
          data: { path: tiny(50000), options: { ...sharp, size: 0.5 } },
        },
        { id: "ok", type: "pen", data: { path: tiny(200), options: sharp } },
      ]);
    } finally {
      console.error = error;
    }
    return {
      ids: app.getItems().map((item: any) => item.getId()),
      ms: performance.now() - started,
    };
  });
  expect(result.ids).toEqual(["ok"]);
  // Checking costs one outline each, not seconds per frame. The bound is
  // loose on purpose: it catches a cost that grows out of hand, not a slow
  // or busy runner.
  expect(result.ms).toBeLessThan(15000);
});

test("tools that draw nothing take no items", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const error = console.error;
    console.error = () => {};
    try {
      for (const type of ["pointer", "move", "clear"]) {
        app.importItem({ id: type, type, data: {} });
      }
    } finally {
      console.error = error;
    }
    return app.exportItems();
  });
  expect(result).toEqual([]);
});

test("a stroke with very many points has a box", async ({ page }) => {
  const box = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const path = Array.from({ length: 90_000 }, (_, i) => ({
      x: i % 300,
      y: Math.floor(i / 300),
    }));
    app.importItems([{ id: "p", type: "pen", data: { path, options: { size: 2 } } }]);
    return app.getItemById("p").getBounds();
  });
  // With all of the ink: up to 0.75 × the size from the points.
  expect(box).toEqual({ x: -1.5, y: -1.5, width: 302, height: 302 });
});

test("an update carrying another item's id is refused", async ({ page }) => {
  const ids = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const rect = (id: string) => ({
      id,
      type: "rect",
      data: { x1: 0, y1: 0, x2: 10, y2: 10, options: {} },
    });
    app.importItems([rect("a"), rect("b")]);
    const error = console.error;
    console.error = () => {};
    try {
      app.updateItem("a", rect("b"));
    } finally {
      console.error = error;
    }
    return app.getItems().map((item: any) => item.getId());
  });
  expect(ids).toEqual(["a", "b"]);
});

test("the text editors hold no more than an item may", async ({ page }) => {
  const lengths = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "t", type: "text", data: { x: 0, y: 0, content: "hi", options: { fontSize: 16 } } },
      { id: "s", type: "sticky", data: { x1: 100, y1: 0, x2: 200, y2: 100, content: "", fontSize: 16 } },
    ]);
    const result: number[] = [];
    for (const id of ["t", "s"]) {
      app.editItem(id);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const editor = (document.activeElement?.shadowRoot?.activeElement ??
        document.activeElement) as HTMLTextAreaElement;
      result.push(editor.maxLength);
    }
    return result;
  });
  expect(lengths).toEqual([100_000, 100_000]);
});

test("a picture too large to decode safely is shown as a placeholder", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    // The header of a 30,000 × 30,000 PNG: decoding it would take gigabytes.
    const bytes = [
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
      0x49, 0x48, 0x44, 0x52, 0, 0, 0x75, 0x30, 0, 0, 0x75, 0x30, 8, 6, 0, 0, 0,
    ];
    const src = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
    app.importItems([
      { id: "big", type: "picture", data: { x1: 0, y1: 0, x2: 100, y2: 100, src } },
    ]);
  });
  await expect
    .poll(() => warnings.join("\n"))
    .toMatch(/Picture big: not loaded, as it is too large \(30000 × 30000 pixels\)/);
});

test("a picture source behind an invisible character is refused without a request", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && requests.push(r.url()));
  const warnings: string[] = [];
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "feff",
        type: "picture",
        // URL parsing strips U+FEFF, so this would resolve to the page's origin.
        data: { x1: 0, y1: 0, x2: 100, y2: 100, src: "\uFEFFblob:/../../../api/x?y=1" },
      },
    ]);
  });
  const status = () =>
    page.evaluate(() => (document.getElementById("app") as any).getItemById("feff")?.status);
  await expect.poll(status).toBe("error");
  await page.waitForTimeout(200);
  expect(requests).toEqual([]);
});
