import { readFileSync } from "node:fs";
import {
  test,
  openApp,
  drawShape,
  worldToClient,
  readPng,
  expect,
} from "./helpers";
import type { Download, Page } from "@playwright/test";

/** Open the menu and click an Export submenu entry by its (partial) label. */
async function openExport(page: Page, label: string): Promise<void> {
  const menu = page.locator("simple-whiteboard-menu");
  await menu.locator(".menu-button").click();
  await menu.locator(".menu-item", { hasText: "Export" }).first().hover();
  await menu.locator(".submenu-item", { hasText: label }).click();
}

/**
 * Assert a captured download is a PNG with the expected filename prefix, and
 * return its bytes.
 */
async function expectPng(download: Download, prefix: RegExp): Promise<Buffer> {
  expect(download.suggestedFilename()).toMatch(prefix);
  const path = await download.path();
  const bytes = readFileSync(path);
  // PNG magic number: 89 50 4E 47.
  expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(bytes.length).toBeGreaterThan(100);
  return bytes;
}

/** A solid red square (world 300, -150 to 360, -90), to find in an image. */
const SOLID = { x1: 300, y1: -150, x2: 360, y2: -90 };
const addSolid = (page: Page) =>
  page.evaluate((box) => {
    (document.getElementById("app") as any).importItem({
      id: "solid",
      type: "rect",
      data: {
        ...box,
        options: { stroke: "#ff0000", fill: "#ff0000", fillStyle: "solid" },
      },
    });
  }, SOLID);

/** The board's items' combined box, in world units. */
const boardBounds = (page: Page) =>
  page.evaluate(() => {
    const boxes = (document.getElementById("app") as any)
      .getItems()
      .map((item: any) => item.getBounds());
    const x = Math.min(...boxes.map((b: any) => b.x));
    const y = Math.min(...boxes.map((b: any) => b.y));
    const right = Math.max(...boxes.map((b: any) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b: any) => b.y + b.height));
    return { x, y, width: right - x, height: bottom - y };
  });

const isRed = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
/** White, or one of the background's light grey dots. */
const isLight = ([r, g, b]: number[]) => r > 200 && g > 200 && b > 200;

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await drawShape(page, "rect", -200, -80, -60, 30, { strokeWidth: 3 });
  await drawShape(page, "arrow", 40, 100, 220, -20, { strokeWidth: 3 });
});

test("exports the current view as a PNG", async ({ page }) => {
  await addSolid(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    openExport(page, "Current view"),
  ]);
  const png = await expectPng(download, /^whiteboard-\d.*\.png$/);
  // The canvas as it is on screen, with the square where it shows.
  const view = await page.evaluate(
    ([x, y]) => {
      const app = document.getElementById("app") as any;
      const canvas = app.getCanvasElement() as HTMLCanvasElement;
      const at = app.getCoordsContext().convertToCanvas(x, y);
      return {
        width: canvas.width,
        height: canvas.height,
        fx: at.x / canvas.clientWidth,
        fy: at.y / canvas.clientHeight,
      };
    },
    [(SOLID.x1 + SOLID.x2) / 2, (SOLID.y1 + SOLID.y2) / 2]
  );
  const image = await readPng(page, png, [[view.fx, view.fy]]);
  expect({ width: image.width, height: image.height }).toEqual({
    width: view.width,
    height: view.height,
  });
  expect(isRed(image.pixels[0])).toBe(true);
});

test("exports the full view as a PNG", async ({ page }) => {
  await addSolid(page);
  // Moved away, so the export cannot just copy the screen.
  await page.evaluate(() =>
    (document.getElementById("app") as any).setZoomAtPoint(0.5, 0, 0)
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    openExport(page, "Full view"),
  ]);
  const png = await expectPng(download, /^whiteboard-full-.*\.png$/);
  // Every item, with a margin of 24 around them, at twice the size.
  const box = await boardBounds(page);
  const padded = { width: box.width + 48, height: box.height + 48 };
  const centre = {
    x: (SOLID.x1 + SOLID.x2) / 2 - (box.x - 24),
    y: (SOLID.y1 + SOLID.y2) / 2 - (box.y - 24),
  };
  const image = await readPng(page, png, [
    [centre.x / padded.width, centre.y / padded.height],
    [0, 0],
  ]);
  expect(image.width).toBeCloseTo(padded.width * 2, -1);
  expect(image.height).toBeCloseTo(padded.height * 2, -1);
  expect(isRed(image.pixels[0])).toBe(true);
  expect(isLight(image.pixels[1])).toBe(true);
});

test("downloadFullViewAsPng takes a file name and a background colour", async ({
  page,
}) => {
  await page.evaluate(() => {
    (document.getElementById("app") as any).dottedBackground = false;
  });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.evaluate(() =>
      (document.getElementById("app") as any).downloadFullViewAsPng({
        fileName: "board.png",
        backgroundColor: "#00ff00",
      })
    ),
  ]);
  const png = await expectPng(download, /^board\.png$/);
  const { pixels } = await readPng(page, png, [[0, 0]]);
  expect(pixels[0].slice(0, 3)).toEqual([0, 255, 0]);
});

test("exports a selected area as a PNG after dragging a marquee", async ({ page }) => {
  await openExport(page, "Selected area");

  // We are now in area-select mode: dragging a rectangle triggers the export.
  const downloadPromise = page.waitForEvent("download");
  const a = await worldToClient(page, -120, -60);
  const b = await worldToClient(page, 160, 80);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();

  const download = await downloadPromise;
  const png = await expectPng(download, /^whiteboard-area-.*\.png$/);
  // The 280 × 140 area dragged over, at twice the size.
  const image = await readPng(page, png);
  expect(image.width).toBeCloseTo(560, -1);
  expect(image.height).toBeCloseTo(280, -1);
});

test("pressing Escape cancels the area-export selection", async ({ page }) => {
  await openExport(page, "Selected area");

  // After Escape the marquee is cancelled, so a subsequent drag must not export.
  await page.keyboard.press("Escape");

  let downloaded = false;
  page.on("download", () => (downloaded = true));
  const a = await worldToClient(page, -100, -50);
  const b = await worldToClient(page, 100, 50);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(downloaded).toBe(false);
});

test.describe("area export from the keyboard", () => {
  const liveText = async (page: Page) =>
    (
      await page.locator("simple-whiteboard").locator('[role="status"]').textContent()
    )?.trim();

  test("the mode is announced, and Enter exports the view", async ({ page }) => {
    await openExport(page, "Selected area");
    await expect.poll(() => liveText(page)).toMatch(/^Drag over the area to export/);
    await page.locator("simple-whiteboard").locator("canvas").focus();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.keyboard.press("Enter"),
    ]);
    await expectPng(download, /^whiteboard-area-.*\.png$/);
  });

  test("Escape announces the cancellation", async ({ page }) => {
    await openExport(page, "Selected area");
    await page.locator("simple-whiteboard").locator("canvas").focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => liveText(page)).toBe("Export cancelled");
  });
});
