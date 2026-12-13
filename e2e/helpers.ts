import { test as base, Locator, Page, expect } from "@playwright/test";

/**
 * Playwright's `test`, failing any test whose page throws an uncaught error,
 * even when the test itself checks something else. A test that expects one
 * can read and empty `pageErrors`.
 */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

/** Open the whiteboard demo page and wait until all 12 tools are registered. */
export async function openApp(page: Page, url = "/app.html"): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !!customElements.get("simple-whiteboard"));
  await page.waitForFunction(() => {
    const app = document.getElementById("app") as any;
    return app?.shadowRoot?.querySelectorAll(".tools button").length === 12;
  });
}

/** The exported item types currently on the board, in stacking order. */
export async function itemTypes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const app = document.getElementById("app") as any;
    return app.getItems().map((i: any) => i.getType());
  });
}

/** How many items are on the board. */
export async function itemCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const app = document.getElementById("app") as any;
    return app.getItems().length;
  });
}

/** Activate a tool by name via the public API. */
export async function setTool(page: Page, tool: string): Promise<void> {
  await page.evaluate((t) => {
    (document.getElementById("app") as any).setCurrentTool(t);
  }, tool);
}

/** Convert world coordinates to viewport (client) coordinates. */
export async function worldToClient(
  page: Page,
  wx: number,
  wy: number
): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([x, y]) => {
      const app = document.getElementById("app") as any;
      const canvas = app.shadowRoot.querySelector("canvas") as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      const p = app.getCoordsContext().convertToCanvas(x, y);
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    [wx, wy]
  );
}

/**
 * Draw a shape by pressing and dragging on the canvas with the real mouse
 * (world coordinates), so the whole event → tool → item pipeline is exercised.
 */
export async function drawShape(
  page: Page,
  tool: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options?: Record<string, unknown>
): Promise<void> {
  await setTool(page, tool);
  if (options) {
    await page.evaluate(
      ([t, o]) => {
        const inst = (document.getElementById("app") as any).getToolInstance(t);
        inst?.updateCurrentOptions?.(o);
      },
      [tool, options] as const
    );
  }
  const a = await worldToClient(page, x1, y1);
  const b = await worldToClient(page, x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

/** Select the item under a world-space point using the pointer tool. */
export async function selectAt(page: Page, wx: number, wy: number): Promise<void> {
  await setTool(page, "pointer");
  const p = await worldToClient(page, wx, wy);
  await page.mouse.click(p.x, p.y);
}

/** Read the currently selected item's id (or null). */
export async function selectedId(page: Page): Promise<string | null> {
  return page.evaluate(() =>
    (document.getElementById("app") as any).getSelectedItemId()
  );
}

/**
 * Press Tab to move focus to the next control. WebKit on macOS follows the
 * system's keyboard-navigation setting and only tabs to text fields unless
 * Option is held, so it gets Alt+Tab there; everywhere else this is plain Tab.
 */
export async function pressTab(page: Page): Promise<void> {
  const browser = page.context().browser()?.browserType().name();
  const key =
    browser === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(key);
}

/**
 * Decode a PNG in the page: its size, and the RGBA colour at each point,
 * given as fractions of the width and height (`[0, 0]` is the top-left
 * pixel, `[0.5, 0.5]` the centre).
 */
export async function readPng(
  page: Page,
  png: Buffer,
  points: Array<[number, number]> = []
): Promise<{ width: number; height: number; pixels: number[][] }> {
  return page.evaluate(
    async ([b64, at]) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const { width, height } = bitmap;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const pixels = at.map(([fx, fy]) =>
        Array.from(
          ctx.getImageData(
            Math.min(width - 1, Math.floor(fx * width)),
            Math.min(height - 1, Math.floor(fy * height)),
            1,
            1
          ).data
        )
      );
      return { width, height, pixels };
    },
    [png.toString("base64"), points] as const
  );
}

/**
 * Wait until an element's animations (and its descendants') have finished,
 * e.g. a popup's pop-in, before measuring it.
 */
export async function animationsDone(locator: Locator): Promise<void> {
  await locator.evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => undefined))
    )
  );
}

/** Assert the page produced no uncaught errors during the test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

export { expect };
