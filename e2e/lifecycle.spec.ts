import { test } from "@playwright/test";
import { openApp, drawShape, itemCount, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** Rectangle options that make its inside opaque, so it is easy to sample. */
const SOLID = { fill: "#000", fillStyle: "solid" };

/** Wait until any scheduled update and redraw have run. */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );

/**
 * Whether the board's on-screen canvas (the one in its shadow root) has
 * something drawn under a world point, and whether the board still draws on
 * that very canvas.
 */
const canvasState = (page: Page, wx: number, wy: number) =>
  page.evaluate(
    ([x, y]) => {
      const app = document.getElementById("app") as any;
      const shown = app.shadowRoot.querySelector("canvas") as HTMLCanvasElement;
      const p = app.getCoordsContext().convertToCanvas(x, y);
      const ratio = shown.width / shown.clientWidth;
      const alpha = shown
        .getContext("2d")!
        .getImageData(Math.round(p.x * ratio), Math.round(p.y * ratio), 1, 1)
        .data[3];
      return {
        sameCanvas: app.getCanvasElement() === shown,
        width: shown.width,
        clientWidth: shown.clientWidth,
        drawn: alpha > 0,
      };
    },
    [wx, wy]
  );

/** Detach the board, run `whileDetached` (in the page), then attach it again. */
const detachAndReattach = (page: Page, whileDetached?: string) =>
  page.evaluate(async (code) => {
    const app = document.getElementById("app") as any;
    const parent = app.parentElement as HTMLElement;
    const next = app.nextSibling;
    app.remove();
    if (code) {
      new Function("app", code)(app);
    }
    // Let any update scheduled while detached run before coming back.
    await new Promise((resolve) => setTimeout(resolve, 50));
    parent.insertBefore(app, next);
  }, whileDetached);

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    (document.getElementById("app") as any).dottedBackground = false;
  });
});

test("a board moved in the page keeps drawing", async ({ page }) => {
  await drawShape(page, "rect", -200, -60, -80, 40, SOLID);
  await detachAndReattach(page);
  await settle(page);
  expect((await canvasState(page, -140, -10)).drawn).toBe(true);

  await drawShape(page, "rect", 60, -40, 180, 60, SOLID);
  await settle(page);
  expect(await itemCount(page)).toBe(2);
  const state = await canvasState(page, 120, 10);
  expect(state.sameCanvas).toBe(true);
  expect(state.drawn).toBe(true);
});

test("a board that changed while detached keeps drawing once back", async ({
  page,
}) => {
  // A peer's change arrives while the board is out of the page (e.g. a tab
  // panel that detaches its content), which re-renders the element.
  await detachAndReattach(
    page,
    `app.importItem({ id: "peer", type: "rect", data: {
       x1: -200, y1: -60, x2: -80, y2: 40,
       options: { fill: "#000", fillStyle: "solid" } } });`
  );
  await settle(page);

  const back = await canvasState(page, -140, -10);
  expect(back.sameCanvas).toBe(true);
  expect(back.width).toBeGreaterThan(0);
  expect(back.drawn).toBe(true);

  await drawShape(page, "rect", 60, -40, 180, 60, SOLID);
  await settle(page);
  expect(await itemCount(page)).toBe(2);
  expect((await canvasState(page, 120, 10)).drawn).toBe(true);
});

test("a board brought back follows its size again", async ({ page }) => {
  await detachAndReattach(page, "app.requestUpdate();");
  await page.evaluate(() => {
    document.querySelector("main")!.style.width = "500px";
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        (document.getElementById("app") as any).getViewSize().width
      )
    )
    .toBe(500);
});

test("undo and shortcuts still work after coming back", async ({ page }) => {
  await drawShape(page, "rect", -200, -60, -80, 40, SOLID);
  await detachAndReattach(page, "app.requestUpdate();");
  await settle(page);

  // Focus the canvas, as a click would, and undo from the keyboard.
  await page.evaluate(() =>
    (document.getElementById("app") as any).getCanvasElement().focus()
  );
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => itemCount(page)).toBe(0);
});

test("a drag cut short by detaching is still one undo step", async ({
  page,
}) => {
  await page.evaluate(() =>
    (document.getElementById("app") as any).setCurrentTool("rect")
  );
  const box = await page.evaluate(() => {
    const r = (document.getElementById("app") as any)
      .getCanvasElement()
      .getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 60, { steps: 4 });

  // The board goes away mid-drag, so the release never reaches it, and it is
  // only shown again later.
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    (window as any).boardSlot = [app.parentElement, app.nextSibling, app];
    app.remove();
  });
  await page.mouse.up();
  await page.evaluate(() => {
    const [parent, next, app] = (window as any).boardSlot;
    parent.insertBefore(app, next);
  });

  expect(await itemCount(page)).toBe(1);
  expect(
    await page.evaluate(() => (document.getElementById("app") as any).canUndo())
  ).toBe(true);
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await itemCount(page)).toBe(0);
});

test.describe("host element sizing", () => {
  test("a height set on the element applies, and hidden hides it", async ({ page }) => {
    const sizes = await page.evaluate(async () => {
      const app = document.getElementById("app") as HTMLElement;
      app.style.height = "300px";
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const root = app.shadowRoot!.querySelector(".root") as HTMLElement;
      const shown = {
        host: app.getBoundingClientRect().height,
        root: root.getBoundingClientRect().height,
        display: getComputedStyle(app).display,
      };
      app.hidden = true;
      return { ...shown, hidden: getComputedStyle(app).display };
    });
    expect(sizes).toEqual({ host: 300, root: 300, display: "block", hidden: "none" });
  });
});
