import type { Page } from "@playwright/test";
import {
  test,
  drawShape,
  expect,
  itemCount,
  openApp,
  trackErrors,
} from "./helpers";

/**
 * The demo page's WebMCP tools (src/demo/webmcp.ts). Browsers do not ship
 * WebMCP without a flag, so a fake `document.modelContext` records the tools
 * the page registers, and the tests call their `execute` like an agent would.
 */

type Result = {
  content: { type: string; text?: string; data?: string; mimeType?: string }[];
  isError?: boolean;
};

/** Install a fake WebMCP entry point before the page's scripts run. */
const installFakeModelContext = (page: Page, on: "document" | "navigator") =>
  page.addInitScript((where) => {
    const tools = new Map<string, any>();
    (window as any).__webmcpTools = tools;
    const modelContext = {
      registerTool(tool: any, options?: { signal?: AbortSignal }) {
        if (tools.has(tool.name)) {
          return Promise.reject(new Error(`duplicate tool ${tool.name}`));
        }
        tools.set(tool.name, tool);
        options?.signal?.addEventListener("abort", () =>
          tools.delete(tool.name)
        );
        return Promise.resolve();
      },
    };
    Object.defineProperty(
      where === "document" ? document : navigator,
      "modelContext",
      {
        configurable: true,
        value: modelContext,
      }
    );
  }, on);

const TOOL_NAMES = [
  "list_tools",
  "describe_tool",
  "get_board",
  "snapshot_region",
  "add_items",
  "update_items",
  "remove_items",
  "wait_for_changes",
  "draw_diagram",
  "draw_grid",
  "draw_mark",
  "center_view",
];

/** Open the demo with the fake API and wait for every tool. */
const openWithWebMCP = async (page: Page) => {
  await installFakeModelContext(page, "document");
  await openApp(page);
  await page.waitForFunction(
    (n) => (window as any).__webmcpTools?.size === n,
    TOOL_NAMES.length
  );
};

/** Call a tool's `execute` in the page, as an agent would. */
const call = (page: Page, name: string, input: unknown = {}): Promise<Result> =>
  page.evaluate(
    ([n, i]) =>
      (window as any).__webmcpTools
        .get(n)
        .execute(i, { signal: new AbortController().signal }),
    [name, input] as const
  );

/** Call a tool and parse its JSON answer; fails on an error result. */
const callJson = async (page: Page, name: string, input: unknown = {}) => {
  const result = await call(page, name, input);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return JSON.parse(result.content[0].text!);
};

test.describe("WebMCP (demo page)", () => {
  test("registers its tools and shows the footer note", async ({ page }) => {
    const errors = trackErrors(page);
    await openWithWebMCP(page);
    const names = await page.evaluate(() => [
      ...(window as any).__webmcpTools.keys(),
    ]);
    expect(names.sort()).toEqual([...TOOL_NAMES].sort());
    const descriptors = await page.evaluate(() =>
      [...(window as any).__webmcpTools.values()].map((t: any) => ({
        name: t.name,
        description: t.description,
        schemaType: t.inputSchema?.type,
        execute: typeof t.execute,
      }))
    );
    for (const d of descriptors) {
      expect(d.description.length, d.name).toBeGreaterThan(40);
      expect(d.schemaType, d.name).toBe("object");
      expect(d.execute, d.name).toBe("function");
    }
    await expect(page.locator("#webmcp-note")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("registers nothing without the API", async ({ page }) => {
    const errors = trackErrors(page);
    const infos: string[] = [];
    page.on("console", (m) => infos.push(m.text()));
    await openApp(page);
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(
        () => "modelContext" in document || "modelContext" in (navigator as any)
      )
    ).toBe(false);
    await expect(page.locator("#webmcp-note")).toBeHidden();
    expect(infos.filter((t) => t.includes("WebMCP"))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("falls back to navigator.modelContext", async ({ page }) => {
    await installFakeModelContext(page, "navigator");
    await openApp(page);
    await page.waitForFunction(
      (n) => (window as any).__webmcpTools?.size === n,
      TOOL_NAMES.length
    );
  });

  test("list_tools and describe_tool cover the registered tools", async ({
    page,
  }) => {
    await openWithWebMCP(page);
    const listed = await callJson(page, "list_tools");
    const registered = await page.evaluate(() =>
      [...document.querySelectorAll("#app *")]
        .filter((el: any) => typeof el.getTool === "function")
        .map((el: any) => el.getTool().getName())
    );
    const drawing = listed.tools.map((t: any) => t.name);
    expect([...drawing, ...listed.nonDrawingTools].sort()).toEqual(
      [...registered].sort()
    );
    expect(drawing.sort()).toEqual([
      "arrow",
      "circle",
      "line",
      "pen",
      "picture",
      "rect",
      "sticky",
      "text",
    ]);
    expect(listed.nonDrawingTools.sort()).toEqual([
      "clear",
      "eraser",
      "move",
      "pointer",
    ]);
    for (const tool of listed.tools) {
      expect(tool.drawsItems).toBe(true);
      expect(tool.description.length).toBeGreaterThan(10);
    }

    // Every tool is described, and every example payload is accepted as is.
    for (const name of registered) {
      const doc = await callJson(page, "describe_tool", { name });
      expect(doc.name).toBe(name);
      expect(doc.summary.length).toBeGreaterThan(10);
      if (doc.drawsItems) {
        expect(doc.fields.length).toBeGreaterThan(1);
        expect(doc.examples.length).toBeGreaterThan(0);
        const added = await callJson(page, "add_items", {
          items: doc.examples,
        });
        expect(added.ids).toHaveLength(doc.examples.length);
      }
    }
    const unknown = await call(page, "describe_tool", { name: "nope" });
    expect(unknown.isError).toBe(true);
    expect(unknown.content[0].text).toContain("no tool named");
  });

  test("add_items adds as one undo step and refuses invalid data", async ({
    page,
  }) => {
    await openWithWebMCP(page);
    const added = await callJson(page, "add_items", {
      items: [
        { type: "rect", data: { x1: 0, y1: 0, x2: 100, y2: 50, options: {} } },
        {
          id: "my-text",
          type: "text",
          data: { x: 0, y: -40, content: "Hello", options: { fontSize: 16 } },
        },
      ],
    });
    expect(added.ids).toHaveLength(2);
    expect(added.ids[1]).toBe("my-text");
    expect(added.added[0].bounds).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
    expect(await itemCount(page)).toBe(2);

    // The validator's own message; nothing is added.
    const invalid = await call(page, "add_items", {
      items: [
        { type: "circle", data: { x: 0, y: 0, diameter: 10, options: {} } },
        { type: "rect", data: { x1: "a", y1: 0, x2: 1, y2: 1, options: {} } },
      ],
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.content[0].text).toMatch(
      /Invalid rect item ".+": data\.x1 must be a number/
    );
    const unknownType = await call(page, "add_items", {
      items: [{ type: "hexagon", data: {} }],
    });
    expect(unknownType.isError).toBe(true);
    const duplicate = await call(page, "add_items", {
      items: [
        {
          id: "my-text",
          type: "text",
          data: { x: 0, y: 0, content: "x", options: { fontSize: 16 } },
        },
      ],
    });
    expect(duplicate.content[0].text).toContain("already exists");
    const pointer = await call(page, "add_items", {
      items: [{ type: "pointer", data: {} }],
    });
    expect(pointer.content[0].text).toContain("draws no items");
    expect(await itemCount(page)).toBe(2);

    // One undo removes the whole batch.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await itemCount(page)).toBe(0);
    await page.evaluate(() => (document.getElementById("app") as any).redo());
    expect(await itemCount(page)).toBe(2);
  });

  test("update_items and remove_items", async ({ page }) => {
    await openWithWebMCP(page);
    const { ids } = await callJson(page, "add_items", {
      items: [
        {
          type: "rect",
          data: { x1: 0, y1: 0, x2: 100, y2: 50, options: { strokeWidth: 3 } },
        },
        {
          type: "text",
          data: { x: 0, y: -40, content: "?", options: { fontSize: 16 } },
        },
      ],
    });
    const [rect, text] = ids;
    const updated = await callJson(page, "update_items", {
      updates: [
        { id: text, data: { content: "A cat" } },
        { id: rect, data: { x2: 200, options: { stroke: "#ff1a40" } } },
      ],
    });
    expect(updated.updated).toHaveLength(2);
    const data = await page.evaluate(
      ([r, t]) => {
        const app = document.getElementById("app") as any;
        return [
          app.getItemById(r).export().data,
          app.getItemById(t).export().data,
        ];
      },
      [rect, text]
    );
    expect(data[0].x2).toBe(200);
    // Options are merged, not replaced.
    expect(data[0].options).toMatchObject({
      stroke: "#ff1a40",
      strokeWidth: 3,
    });
    expect(data[1].content).toBe("A cat");

    const invalid = await call(page, "update_items", {
      updates: [{ id: text, data: { options: { fontSize: -4 } } }],
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.content[0].text).toContain("fontSize");
    const missing = await call(page, "update_items", {
      updates: [{ id: "nope", data: {} }],
    });
    expect(missing.isError).toBe(true);

    const removed = await callJson(page, "remove_items", {
      ids: [rect, "nope"],
    });
    expect(removed).toEqual({ removed: [rect], notFound: ["nope"] });
    expect(await itemCount(page)).toBe(1);
  });

  test("get_board lists items, filters by region, and gives the view", async ({
    page,
  }) => {
    await openWithWebMCP(page);
    const path = Array.from({ length: 100 }, (_, i) => ({
      x: 300 + i,
      y: 300 + (i % 7),
    }));
    await callJson(page, "add_items", {
      items: [
        { type: "rect", data: { x1: 0, y1: 0, x2: 100, y2: 50, options: {} } },
        { type: "pen", data: { path, options: { size: 4 } } },
      ],
    });
    const all = await callJson(page, "get_board");
    expect(all.itemCount).toBe(2);
    expect(all.center).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
    });
    expect(all.viewport.width).toBeGreaterThan(0);
    expect(all.contentBounds.x).toBeLessThanOrEqual(0);
    const pen = all.items.find((i: any) => i.type === "pen");
    expect(pen.data.pathPointCount).toBe(100);
    expect(pen.data.path.length).toBeLessThanOrEqual(24);

    const inRegion = await callJson(page, "get_board", {
      region: { x: -10, y: -10, width: 50, height: 50 },
      includeData: false,
    });
    expect(inRegion.items.map((i: any) => i.type)).toEqual(["rect"]);
    expect(inRegion.items[0].data).toBeUndefined();
    const byType = await callJson(page, "get_board", { types: ["pen"] });
    expect(byType.items.map((i: any) => i.type)).toEqual(["pen"]);
  });

  test("wait_for_changes resolves on a user drawing, ignoring the agent's own", async ({
    page,
  }) => {
    await openWithWebMCP(page);
    const region = { x: -150, y: -100, width: 300, height: 200 };
    const { ids } = await callJson(page, "add_items", {
      items: [
        {
          type: "rect",
          data: { x1: -150, y1: -100, x2: 150, y2: 100, options: {} },
        },
      ],
    });
    await page.evaluate(
      ([r, frame]) => {
        (window as any).__wait = (window as any).__webmcpTools
          .get("wait_for_changes")
          .execute(
            { region: r, quietMs: 500, timeoutMs: 20000, ignoreIds: [frame] },
            { signal: new AbortController().signal }
          );
      },
      [region, ids[0]] as const
    );
    // The agent's own change, inside the region, does not count.
    await callJson(page, "add_items", {
      items: [
        { type: "circle", data: { x: 0, y: 0, diameter: 20, options: {} } },
      ],
    });
    // Nor does a user drawing outside the region.
    await drawShape(page, "rect", 400, 300, 450, 340);
    // A pen stroke inside the region does.
    await drawShape(page, "pen", -60, -20, 60, 30);
    const result = await page.evaluate(() => (window as any).__wait);
    const answer = JSON.parse(result.content[0].text);
    expect(answer.status).toBe("changed");
    expect(answer.added.map((i: any) => i.type)).toEqual(["pen"]);
    expect(answer.updated).toEqual([]);
    expect(answer.removed).toEqual([]);
    expect(answer.itemsInRegion).toBe(3);
  });

  test("wait_for_changes times out when nothing happens", async ({ page }) => {
    await openWithWebMCP(page);
    const answer = await callJson(page, "wait_for_changes", {
      timeoutMs: 600,
    });
    expect(answer.status).toBe("timeout");
    expect(answer.waitedMs).toBeGreaterThanOrEqual(550);
  });

  test("wait_for_changes catches up from a cursor", async ({ page }) => {
    await openWithWebMCP(page);
    const first = await callJson(page, "wait_for_changes", { timeoutMs: 300 });
    expect(first.status).toBe("timeout");
    expect(typeof first.cursor).toBe("number");

    // The user draws between two calls.
    await drawShape(page, "rect", -60, -40, 60, 40);
    await expect.poll(() => itemCount(page)).toBe(1);

    // Without a cursor, only later changes count, as before.
    const fresh = await callJson(page, "wait_for_changes", { timeoutMs: 300 });
    expect(fresh.status).toBe("timeout");

    // From the cursor, the drawing counts, and the next cursor follows on.
    const caught = await callJson(page, "wait_for_changes", {
      since: first.cursor,
      quietMs: 300,
      timeoutMs: 5000,
    });
    expect(caught.status).toBe("changed");
    expect(caught.added.map((i: any) => i.type)).toEqual(["rect"]);
    expect(caught.cursor).toBeGreaterThan(first.cursor);
    const after = await callJson(page, "wait_for_changes", {
      since: caught.cursor,
      timeoutMs: 300,
    });
    expect(after.status).toBe("timeout");

    // An unknown cursor falls back to waiting for new changes.
    const unknown = await callJson(page, "wait_for_changes", {
      since: 123456,
      timeoutMs: 300,
    });
    expect(unknown.status).toBe("timeout");
    expect(unknown.note).toMatch(/cursor/);
  });

  test("draw_diagram lays out boxes, labels and arrows", async ({ page }) => {
    const errors = trackErrors(page);
    await openWithWebMCP(page);
    const result = await callJson(page, "draw_diagram", {
      nodes: [
        { id: "web", label: "Frontend" },
        { id: "api", label: "Backend API" },
        { id: "db", label: "Postgres", kind: "circle" },
        { id: "q", label: "Job queue", kind: "note" },
      ],
      edges: [
        { from: "web", to: "api", label: "HTTPS" },
        { from: "api", to: "db" },
        { from: "api", to: "q" },
      ],
      direction: "LR",
    });
    expect(Object.keys(result.nodes).sort()).toEqual(["api", "db", "q", "web"]);
    // Layers, left to right.
    expect(result.nodes.api.box.x).toBeGreaterThan(result.nodes.web.box.x);
    expect(result.nodes.db.box.x).toBeGreaterThan(result.nodes.api.box.x);
    // The queue and the database share a layer (same column centre).
    const mid = (b: any) => b.x + b.width / 2;
    expect(mid(result.nodes.q.box)).toBeCloseTo(mid(result.nodes.db.box), 1);
    const types = await page.evaluate((ids: string[]) => {
      const app = document.getElementById("app") as any;
      return ids.map((id) => app.getItemById(id).getType());
    }, result.ids);
    const count = (t: string) => types.filter((x: string) => x === t).length;
    expect(count("rect")).toBe(2);
    expect(count("circle")).toBe(1);
    expect(count("sticky")).toBe(1);
    expect(count("arrow")).toBe(3);
    // Three node labels and one edge label.
    expect(count("text")).toBe(4);
    // One undo step for the whole diagram.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await itemCount(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("draw_grid and draw_mark draw a tic-tac-toe board", async ({ page }) => {
    await openWithWebMCP(page);
    const grid = await callJson(page, "draw_grid", {
      x: 0,
      y: 0,
      size: 100,
      rows: 3,
      cols: 3,
    });
    expect(grid.lineIds).toHaveLength(4);
    expect(grid.cells).toHaveLength(9);
    expect(grid.cells[4]).toEqual({
      row: 1,
      col: 1,
      rect: { x: 100, y: 100, width: 100, height: 100 },
      center: { x: 150, y: 150 },
    });
    const x = await callJson(page, "draw_mark", { row: 0, col: 2, mark: "X" });
    expect(x.ids).toHaveLength(2);
    const o = await callJson(page, "draw_mark", { row: 1, col: 1, mark: "O" });
    expect(o.ids).toHaveLength(1);
    const board = await callJson(page, "get_board", { types: ["circle"] });
    expect(board.items[0].gridCell).toEqual({
      gridId: grid.gridId,
      row: 1,
      col: 1,
    });
    expect(await itemCount(page)).toBe(7);
    const outside = await call(page, "draw_mark", {
      row: 3,
      col: 0,
      mark: "O",
    });
    expect(outside.isError).toBe(true);
  });

  test("snapshot_region returns a PNG image", async ({ page }) => {
    await openWithWebMCP(page);
    await callJson(page, "add_items", {
      items: [
        {
          type: "rect",
          data: {
            x1: 0,
            y1: 0,
            x2: 200,
            y2: 100,
            options: { fill: "#ff1a40", fillStyle: "solid" },
          },
        },
      ],
    });
    const result = await call(page, "snapshot_region", {
      region: { x: 0, y: 0, width: 200, height: 100 },
      maxSize: 100,
    });
    expect(result.isError).toBeFalsy();
    const image = result.content.find((c) => c.type === "image")!;
    expect(image.mimeType).toBe("image/png");
    const bytes = Buffer.from(image.data!, "base64");
    expect(
      [...bytes.subarray(1, 4)].map((b) => String.fromCharCode(b)).join("")
    ).toBe("PNG");
    const meta = JSON.parse(
      result.content.find((c) => c.type === "text")!.text!
    );
    expect(meta).toMatchObject({ width: 100, height: 50, scale: 0.5 });
    // The PNG header gives its size.
    expect(bytes.readUInt32BE(16)).toBe(100);
    expect(bytes.readUInt32BE(20)).toBe(50);

    // The whole board (or the view, when empty) by default.
    const whole = await call(page, "snapshot_region");
    expect(whole.content[0].type).toBe("image");
  });

  test("center_view pans to a point", async ({ page }) => {
    await openWithWebMCP(page);
    const view = await callJson(page, "center_view", { x: 1000, y: 500 });
    expect(view.center.x).toBeCloseTo(1000, 0);
    expect(view.center.y).toBeCloseTo(500, 0);
  });
});
