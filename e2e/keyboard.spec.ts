import { test } from "@playwright/test";
import { openApp, pressTab, expect } from "./helpers";

const status = (page: import("@playwright/test").Page) =>
  page
    .locator("simple-whiteboard")
    .locator('[role="status"]')
    .textContent()
    .then((t) => t?.trim());

/** Pick a tool, and put the focus on the drawing area. */
const focusCanvas = (page: import("@playwright/test").Page, tool: string) =>
  page.evaluate((t) => {
    const app = document.getElementById("app") as any;
    app.setCurrentTool(t);
    app.shadowRoot.querySelector("canvas").focus();
  }, tool);

/** The selection's box, in board units. */
const selectedBox = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const box = app.getSelectedItem()?.getBoundingBox();
    return box ? { ...box } : null;
  });

test.describe("drawing from the keyboard", () => {
  test("Enter with a shape tool adds one in the middle of the view", async ({
    page,
  }) => {
    await openApp(page);
    await focusCanvas(page, "rect");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Rectangle added");

    const result = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const item = app.getSelectedItem();
      const box = item.getBoundingBox();
      const size = app.getViewSize();
      const center = app
        .getCoordsContext()
        .convertFromCanvas(size.width / 2, size.height / 2);
      return {
        count: app.getItems().length,
        type: item.getType(),
        width: box.width,
        height: box.height,
        dx: box.x + box.width / 2 - center.x,
        dy: box.y + box.height / 2 - center.y,
      };
    });
    expect(result.count).toBe(1);
    expect(result.type).toBe("rect");
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(Math.abs(result.dx)).toBeLessThan(1);
    expect(Math.abs(result.dy)).toBeLessThan(1);

    // It is one undo step, like a drawn one.
    await page.keyboard.press("ControlOrMeta+z");
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(0);
  });

  test("Enter adds a circle, then walks the items with the pointer", async ({
    page,
  }) => {
    await openApp(page);
    await focusCanvas(page, "circle");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Circle added");

    // With the selection tool, Enter goes back to walking the items.
    await focusCanvas(page, "pointer");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toContain("1 of 1");
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(1);
  });

  for (const tool of ["text", "sticky"]) {
    test(`Enter with the ${tool} tool opens a new one for typing`, async ({
      page,
    }) => {
      await openApp(page);
      await focusCanvas(page, tool);
      await page.keyboard.press("Enter");
      // The editor takes the focus once it is drawn.
      await expect
        .poll(() =>
          page.evaluate(() => {
            let el: Element | null = document.activeElement;
            while (el?.shadowRoot?.activeElement) {
              el = el.shadowRoot.activeElement;
            }
            return el?.tagName;
          })
        )
        .toBe("TEXTAREA");
      await page.keyboard.type("Hello");
      await expect
        .poll(() =>
          page.evaluate(() => {
            const app = document.getElementById("app") as any;
            return app
              .getItems()
              .map((item: any) => item.export().data.content)
              .join("|");
          })
        )
        .toBe("Hello");
    });
  }
});

test.describe("resizing from the keyboard", () => {
  test("Alt+arrow keys resize the selection, as one undo step each", async ({
    page,
  }) => {
    await openApp(page);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "r",
          type: "rect",
          data: { x1: 0, y1: 0, x2: 100, y2: 60, options: {} },
        },
      ]);
      app.setSelectedItemId("r");
    });
    await focusCanvas(page, "pointer");
    const zoom = await page.evaluate(() =>
      (document.getElementById("app") as any).getCoordsContext().getZoom()
    );

    await page.keyboard.press("Alt+ArrowRight");
    let box = (await selectedBox(page))!;
    expect(box.x).toBeCloseTo(0);
    expect(box.width).toBeCloseTo(100 + 10 / zoom);
    expect(box.height).toBeCloseTo(60);
    await expect
      .poll(() => status(page))
      .toBe(`Resized to ${Math.round(box.width)} × 60`);

    await page.keyboard.press("Alt+Shift+ArrowDown");
    box = (await selectedBox(page))!;
    expect(box.height).toBeCloseTo(60 + 50 / zoom);

    await page.keyboard.press("ControlOrMeta+z");
    box = (await selectedBox(page))!;
    expect(box.width).toBeCloseTo(100 + 10 / zoom);
    expect(box.height).toBeCloseTo(60);

    // Shrinking stops at a minimum size rather than flipping the item.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Alt+Shift+ArrowLeft");
    }
    box = (await selectedBox(page))!;
    expect(box.width).toBeGreaterThan(0);
    expect(box.x).toBeCloseTo(0);
  });

  test("a turned item grows along its own sides", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "r",
          type: "rect",
          data: {
            x1: 0,
            y1: 0,
            x2: 100,
            y2: 60,
            rotation: Math.PI / 2,
            options: {},
          },
        },
      ]);
      app.setSelectedItemId("r");
    });
    await focusCanvas(page, "pointer");
    await page.keyboard.press("Alt+Shift+ArrowRight");
    // The item's own frame is turned a quarter: its width is still the
    // width it was drawn with, now 50 units longer.
    const box = (await selectedBox(page))!;
    const zoom = await page.evaluate(() =>
      (document.getElementById("app") as any).getCoordsContext().getZoom()
    );
    expect(box.width).toBeCloseTo(100 + 50 / zoom);
    expect(box.height).toBeCloseTo(60);
  });

  test("several items resize together", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const rect = (id: string, x: number) => ({
        id,
        type: "rect",
        data: { x1: x, y1: 0, x2: x + 50, y2: 50, options: {} },
      });
      app.importItems([rect("a", 0), rect("b", 100)]);
      app.setSelectedItemIds(["a", "b"]);
    });
    await focusCanvas(page, "pointer");
    await page.keyboard.press("Alt+Shift+ArrowRight");
    const boxes = await page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => ({ ...item.getBoundingBox() }))
    );
    expect(boxes[0].x).toBeCloseTo(0);
    expect(boxes[0].width).toBeGreaterThan(50);
    expect(boxes[1].x).toBeGreaterThan(100);
    expect(boxes[1].width).toBeCloseTo(boxes[0].width);
  });

  test("Alt+arrow keys without a selection still pan the view", async ({
    page,
  }) => {
    await openApp(page);
    await focusCanvas(page, "pointer");
    const coords = () =>
      page.evaluate(() =>
        (document.getElementById("app") as any).getCoordsContext().getCoords()
      );
    const before = await coords();
    await page.keyboard.press("Alt+ArrowRight");
    expect(await coords()).not.toEqual(before);
  });
});

test.describe("colour swatches", () => {
  test("the swatches are one tab stop, walked with the arrows", async ({
    page,
  }) => {
    await openApp(page);
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("rect")
    );
    const board = page.locator("simple-whiteboard");
    const group = board.getByRole("radiogroup").first();
    const radios = group.getByRole("radio");
    const count = await radios.count();
    expect(count).toBeGreaterThan(2);

    const checked = group.locator('[role="radio"][aria-checked="true"]');
    const checkedIndex = async () => {
      for (let i = 0; i < count; i++) {
        if ((await radios.nth(i).getAttribute("aria-checked")) === "true") {
          return i;
        }
      }
      return -1;
    };
    const start = await checkedIndex();
    expect(start).toBeGreaterThanOrEqual(0);

    // Only the checked swatch is in the tab order.
    let tabbable = 0;
    for (let i = 0; i < count; i++) {
      if ((await radios.nth(i).getAttribute("tabindex")) === "0") {
        tabbable++;
      }
    }
    expect(tabbable).toBe(1);

    await checked.focus();
    await page.keyboard.press("ArrowRight");
    expect(await checkedIndex()).toBe((start + 1) % count);
    await expect(radios.nth((start + 1) % count)).toBeFocused();

    await page.keyboard.press("End");
    expect(await checkedIndex()).toBe(count - 1);
    await expect(radios.nth(count - 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    expect(await checkedIndex()).toBe(0);
    await page.keyboard.press("ArrowLeft");
    expect(await checkedIndex()).toBe(count - 1);
    await page.keyboard.press("Home");
    expect(await checkedIndex()).toBe(0);
    await expect(radios.nth(0)).toBeFocused();

    // The arrows only change the colour: nothing on the board moves.
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(0);

    // Tab leaves the group in one step.
    await pressTab(page);
    const stillInside = await group.evaluate((el) => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) {
        if (el.contains(active)) return true;
        active = active.shadowRoot.activeElement;
      }
      return active ? el.contains(active) : false;
    });
    expect(stillInside).toBe(false);
  });
});
