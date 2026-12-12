import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp, drawShape, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** Wait until the scheduled redraw (one animation frame) has happened. */
const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );

/** The canvas's backing-store and CSS sizes, and the board's view of them. */
const canvasSizes = (page: Page, selector = "#app") =>
  page.evaluate((sel) => {
    const app = document.querySelector(sel) as any;
    const canvas = app.shadowRoot.querySelector("canvas") as HTMLCanvasElement;
    return {
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
      view: app.getViewSize(),
      ratio: app.getPixelRatio(),
    };
  }, selector);

/**
 * The alpha of the on-screen canvas pixel under a world point, read from the
 * backing store (so in device pixels).
 */
const alphaAtWorld = (page: Page, wx: number, wy: number) =>
  page.evaluate(
    ([x, y]) => {
      const app = document.getElementById("app") as any;
      const canvas = app.shadowRoot.querySelector("canvas") as HTMLCanvasElement;
      const p = app.getCoordsContext().convertToCanvas(x, y);
      const ratio = canvas.width / canvas.clientWidth;
      const ctx = canvas.getContext("2d")!;
      return ctx.getImageData(Math.round(p.x * ratio), Math.round(p.y * ratio), 1, 1)
        .data[3];
    },
    [wx, wy]
  );

/**
 * Put a solid-filled rectangle on the board through the public API, and hide
 * the dotted background so that only shapes show up in sampled pixels.
 */
const addSolidRect = (page: Page, id: string, x: number, y: number, size = 60) =>
  page.evaluate(
    ([id, x, y, size]) => {
      const app = document.getElementById("app") as any;
      app.dottedBackground = false;
      app.importItem({
        id,
        type: "rect",
        data: {
          x1: x,
          y1: y,
          x2: x + size,
          y2: y + size,
          options: { fill: "#000", fillStyle: "solid", stroke: "#000" },
        },
      });
    },
    [id, x, y, size] as const
  );

/** Read the width and height stored in a PNG file's IHDR chunk. */
const pngSize = (path: string) => {
  const bytes = readFileSync(path);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

test.describe("on a HiDPI screen", () => {
  test.use({ deviceScaleFactor: 2 });

  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("the canvas has one backing pixel per device pixel", async ({ page }) => {
    const sizes = await canvasSizes(page);
    expect(sizes.ratio).toBe(2);
    expect(sizes.width).toBe(sizes.clientWidth * 2);
    expect(sizes.height).toBe(sizes.clientHeight * 2);
    // The board still works in CSS pixels.
    expect(sizes.view).toEqual({
      width: sizes.clientWidth,
      height: sizes.clientHeight,
    });
  });

  test("shapes are drawn where they are, and where the pointer is", async ({
    page,
  }) => {
    await addSolidRect(page, "r", -30, -30);
    await nextFrame(page);
    expect(await alphaAtWorld(page, 0, 0)).toBe(255);
    expect(await alphaAtWorld(page, 100, 100)).toBe(0);

    // Drawing with the mouse lands on the world points under the pointer.
    await drawShape(page, "rect", 100, 50, 200, 120);
    const rect = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      return app.exportItems().find((i: any) => i.id !== "r").data;
    });
    // Within a pixel: the mouse lands on whole CSS pixels.
    expect(Math.abs(rect.x1 - 100)).toBeLessThanOrEqual(1);
    expect(Math.abs(rect.y1 - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(rect.x2 - 200)).toBeLessThanOrEqual(1);
    expect(Math.abs(rect.y2 - 120)).toBeLessThanOrEqual(1);
  });

  test("the current view exports at the screen's resolution", async ({
    page,
  }) => {
    const sizes = await canvasSizes(page);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.evaluate(() =>
        (document.getElementById("app") as any).downloadCurrentCanvasAsPng()
      ),
    ]);
    expect(pngSize(await download.path())).toEqual({
      width: sizes.clientWidth * 2,
      height: sizes.clientHeight * 2,
    });
  });
});

test.describe("sizing", () => {
  test("the canvas follows its container without a window resize", async ({
    page,
  }) => {
    await openApp(page);
    const before = await canvasSizes(page);

    // The board fills its container: resize that, not the window.
    await page.evaluate(() => {
      document.querySelector("main")!.style.width = "500px";
    });
    await expect
      .poll(async () => (await canvasSizes(page)).view.width)
      .toBe(500);

    const after = await canvasSizes(page);
    expect(after.width).toBe(Math.round(500 * after.ratio));
    expect(after.view.height).toBe(before.view.height);
    // The world origin stays in the middle of the board.
    const origin = await page.evaluate(() =>
      (document.getElementById("app") as any)
        .getCoordsContext()
        .convertToCanvas(0, 0)
    );
    expect(origin.x).toBe(250);
  });

  test("a board that starts hidden gets its size once shown", async ({
    page,
  }) => {
    await openApp(page);
    await page.evaluate(() => {
      const wrapper = document.createElement("div");
      wrapper.id = "hidden-wrapper";
      wrapper.style.cssText = "display: none; width: 400px; height: 300px";
      const board = document.createElement("simple-whiteboard");
      board.id = "late";
      board.style.cssText = "width: 400px; height: 300px";
      wrapper.append(board);
      document.body.append(wrapper);
    });
    await page.waitForFunction(
      () => !!(document.getElementById("late") as any)?.getCanvasElement()
    );
    expect((await canvasSizes(page, "#late")).view.width).toBe(0);

    await page.evaluate(() => {
      document.getElementById("hidden-wrapper")!.style.display = "block";
    });
    await expect
      .poll(async () => (await canvasSizes(page, "#late")).view.width)
      .toBeGreaterThan(0);
    const sizes = await canvasSizes(page, "#late");
    expect(sizes.view.width).toBe(sizes.clientWidth);
    expect(sizes.width).toBe(Math.round(sizes.clientWidth * sizes.ratio));
  });
});

test.describe("cached shapes", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("a shape is drawn again where it moved to", async ({ page }) => {
    await addSolidRect(page, "r", -30, -30);
    await nextFrame(page);
    expect(await alphaAtWorld(page, 0, 0)).toBe(255);

    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.partialItemUpdateById("r", { x1: 120, y1: 30, x2: 180, y2: 90 });
    });
    await nextFrame(page);
    expect(await alphaAtWorld(page, 0, 0)).toBe(0);
    expect(await alphaAtWorld(page, 150, 60)).toBe(255);

    // A full replacement (as a peer's `update` would send) is redrawn too.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const data = app.getItemById("r").export().data;
      app.updateItem("r", {
        id: "r",
        type: "rect",
        data: { ...data, x1: -30, y1: -30, x2: 30, y2: 30 },
      });
    });
    await nextFrame(page);
    expect(await alphaAtWorld(page, 150, 60)).toBe(0);
    expect(await alphaAtWorld(page, 0, 0)).toBe(255);
  });

  test("shapes keep their place and size when zooming", async ({ page }) => {
    await addSolidRect(page, "r", 40, 40, 40);
    await nextFrame(page);
    expect(await alphaAtWorld(page, 60, 60)).toBe(255);

    await page.evaluate(() =>
      (document.getElementById("app") as any).setZoom(2)
    );
    await nextFrame(page);
    // Inside the shape, and just outside of it, at the new zoom level.
    expect(await alphaAtWorld(page, 60, 60)).toBe(255);
    expect(await alphaAtWorld(page, 74, 74)).toBe(255);
    expect(await alphaAtWorld(page, 90, 90)).toBe(0);
  });
});
