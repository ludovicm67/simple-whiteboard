import { test } from "@playwright/test";
import { openApp, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** A solid black square around the origin, at the centre of the view. */
const addBlackSquare = (page: Page) =>
  page.evaluate(() => {
    (document.getElementById("app") as any).importItems([
      {
        id: "square",
        type: "rect",
        data: {
          x1: -80,
          y1: -80,
          x2: 80,
          y2: 80,
          options: { stroke: "#000000", fill: "#000000", fillStyle: "solid" },
        },
      },
    ]);
  });

/** The brightness (0–255) of the centre of the board's canvas, once drawn. */
const centreBrightness = (page: Page) =>
  page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    await app.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const canvas: HTMLCanvasElement = app.getCanvasElement();
    const [r, g, b] = canvas
      .getContext("2d")!
      .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
    return (r + g + b) / 3;
  });

/** The background colour of the tool-options panel. */
const panelBackground = (page: Page) =>
  page
    .locator("simple-whiteboard .tools")
    .evaluate((el) => getComputedStyle(el).backgroundColor);

const setTheme = (page: Page, theme: string) =>
  page.evaluate((t) => {
    (document.getElementById("app") as any).theme = t;
  }, theme);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openApp(page);
});

test("the board is light by default, and dark on demand", async ({ page }) => {
  const board = page.locator("simple-whiteboard");
  // The demo page follows the system; a plain board is light.
  await setTheme(page, "light");
  await expect(board).toHaveAttribute("theme", "light");
  const light = await panelBackground(page);
  await addBlackSquare(page);
  expect(await centreBrightness(page)).toBeLessThan(40);

  await setTheme(page, "dark");
  await expect(board).toHaveAttribute("theme", "dark");
  expect(await page.evaluate(() => (document.getElementById("app") as any).isDarkTheme())).toBe(true);
  expect(await panelBackground(page)).not.toBe(light);
  // Black ink is drawn light on the dark theme…
  expect(await centreBrightness(page)).toBeGreaterThan(200);
  // …but the item keeps its own colour.
  const options = await page.evaluate(
    () => (document.getElementById("app") as any).exportItems()[0].data.options
  );
  expect(options).toMatchObject({ stroke: "#000000", fill: "#000000" });
});

test("auto follows the system preference, live", async ({ page }) => {
  await setTheme(page, "auto");
  await addBlackSquare(page);
  const isDark = () =>
    page.evaluate(() => (document.getElementById("app") as any).isDarkTheme());

  expect(await isDark()).toBe(false);
  expect(await centreBrightness(page)).toBeLessThan(40);

  // The system's change reaches the page a moment later: wait for the redraw.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => centreBrightness(page)).toBeGreaterThan(200);
  expect(await isDark()).toBe(true);

  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => centreBrightness(page)).toBeLessThan(40);
  expect(await isDark()).toBe(false);
});

test("exporting the current view keeps the items' own colours", async ({
  page,
}) => {
  await setTheme(page, "dark");
  await addBlackSquare(page);
  expect(await centreBrightness(page)).toBeGreaterThan(200);

  // Capture the exported image instead of downloading it.
  const exported = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    const urls: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      urls.push(this.href);
    };
    try {
      await app.downloadCurrentCanvasAsPng();
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
    const image = new Image();
    image.src = urls[0];
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const [r, g, b] = context.getImageData(
      image.width / 2,
      image.height / 2,
      1,
      1
    ).data;
    return (r + g + b) / 3;
  });
  // Black, as drawn on a light board…
  expect(exported).toBeLessThan(40);
  // …and the board itself is dark again.
  expect(await centreBrightness(page)).toBeGreaterThan(200);
});

test("the site's boards follow the pinned site theme", async ({ page }) => {
  await page.goto("/index.html");
  const hero = page.locator("#hero-board");
  await expect(hero).toHaveAttribute("theme", "auto");
  await page.locator("[data-theme-toggle]").first().click();
  await expect(hero).toHaveAttribute("theme", "dark");
  await page.locator("[data-theme-toggle]").first().click();
  await expect(hero).toHaveAttribute("theme", "light");
});
