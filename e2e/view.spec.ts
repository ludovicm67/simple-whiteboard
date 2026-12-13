import { test, openApp, animationsDone, expect } from "./helpers";

const zoom = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getCoordsContext().getZoom()
  );
const coords = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getCoordsContext().getCoords()
  );
const canvasCenter = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const r = app.shadowRoot.querySelector("canvas").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

/** Pick a zoom level from the footer dropdown, e.g. `"200%"`. */
const pickZoom = async (
  page: import("@playwright/test").Page,
  label: string
) => {
  const board = page.locator("simple-whiteboard");
  await board.locator(".footer-tools .zoom-button").click();
  // Anchored on word boundaries so that "50%" does not also match "150%"
  // (regex `hasText` runs against the raw text, spacing included).
  await board
    .locator(".footer-tools .zoom-item")
    .filter({ hasText: new RegExp(`(^|\\s)${label}(\\s|$)`) })
    .click();
};

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("the footer zoom selector changes the zoom level", async ({ page }) => {
  const board = page.locator("simple-whiteboard");
  expect(await zoom(page)).toBe(1);

  await pickZoom(page, "200%");
  expect(await zoom(page)).toBe(2);
  // The button reflects the new level, and the list closed again.
  await expect(board.locator(".footer-tools .zoom-button")).toHaveText("200%");
  await expect(board.locator(".footer-tools .dropdown")).not.toBeVisible();

  await pickZoom(page, "50%");
  expect(await zoom(page)).toBe(0.5);
});

test("the zoom dropdown shows the exact level and closes on Escape", async ({
  page,
}) => {
  const board = page.locator("simple-whiteboard");

  // Wheel zooming lands between two presets: the button shows the real value.
  const c = await canvasCenter(page);
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  await expect
    .poll(async () =>
      (await board.locator(".footer-tools .zoom-button").textContent())?.trim()
    )
    .not.toBe("100%");

  await board.locator(".footer-tools .zoom-button").click();
  await expect(board.locator(".footer-tools .dropdown")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(board.locator(".footer-tools .dropdown")).not.toBeVisible();
});

test("scrolling the wheel over the canvas pans it", async ({ page }) => {
  const before = await coords(page);
  const c = await canvasCenter(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, 150);
  await expect
    .poll(async () => (await coords(page)).y)
    .not.toBe(before.y);
});

test("Ctrl + wheel zooms around the cursor", async ({ page }) => {
  const before = await zoom(page);
  const c = await canvasCenter(page);
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  await expect.poll(() => zoom(page)).toBeGreaterThan(before);
});

test("middle-click dragging pans the canvas", async ({ page }) => {
  const before = await coords(page);
  const c = await canvasCenter(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(c.x + 90, c.y + 50, { steps: 6 });
  await page.mouse.up({ button: "middle" });

  const after = await coords(page);
  expect(Math.abs(after.x - before.x)).toBeGreaterThan(40);
  expect(Math.abs(after.y - before.y)).toBeGreaterThan(20);
});

test("zooming keeps the world point under the cursor stable", async ({ page }) => {
  // Zoom in via the selector, then check a known world point still maps near
  // the canvas center (setZoom anchors on the center).
  const centerWorldBefore = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const r = app.shadowRoot.querySelector("canvas").getBoundingClientRect();
    return app.getCoordsContext().convertFromCanvas(r.width / 2, r.height / 2);
  });
  await pickZoom(page, "200%");
  const centerWorldAfter = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const r = app.shadowRoot.querySelector("canvas").getBoundingClientRect();
    return app.getCoordsContext().convertFromCanvas(r.width / 2, r.height / 2);
  });
  expect(Math.abs(centerWorldAfter.x - centerWorldBefore.x)).toBeLessThan(1);
  expect(Math.abs(centerWorldAfter.y - centerWorldBefore.y)).toBeLessThan(1);
});

test("panning with the move tool survives a window resize", async ({
  page,
}) => {
  await page.evaluate(() =>
    (document.getElementById("app") as any).setCurrentTool("move")
  );
  const before = await coords(page);
  const c = await canvasCenter(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 90, c.y + 50, { steps: 6 });
  await page.mouse.up();

  const panned = await coords(page);
  expect(panned.x - before.x).toBeCloseTo(90, 0);
  expect(panned.y - before.y).toBeCloseTo(50, 0);

  // A resize recentres the canvas, but must keep the pan.
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect.poll(() => coords(page)).toEqual(panned);
});

test("on a short board the zoom list stays inside the board and scrolls", async ({
  page,
}) => {
  await page.evaluate(() => {
    (document.getElementById("app") as HTMLElement).style.height = "220px";
  });
  const board = page.locator("simple-whiteboard");
  await board.locator(".footer-tools .zoom-button").click();
  const list = board.locator(".footer-tools .dropdown");
  await expect(list).toBeVisible();
  // Measured once it has popped in: mid-animation it is scaled down.
  await animationsDone(list);
  const fits = await list.evaluate((el) => {
    let host: Node = el.getRootNode();
    while (host instanceof ShadowRoot && host.host.tagName !== "SIMPLE-WHITEBOARD") {
      host = host.host.getRootNode();
    }
    const box = (host as ShadowRoot).host.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { inside: r.top >= box.top, scrolls: el.scrollHeight > el.clientHeight };
  });
  expect(fits).toEqual({ inside: true, scrolls: true });
  // The last level can still be reached.
  await board.locator(".footer-tools .zoom-item").last().scrollIntoViewIfNeeded();
  await expect(board.locator(".footer-tools .zoom-item").last()).toBeInViewport();
});
