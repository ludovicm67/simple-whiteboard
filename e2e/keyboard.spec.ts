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

test.describe("drawing from the toolbar", () => {
  /** Focus the toolbar's button for a tool (the toolbar is one tab stop). */
  const focusTool = (page: import("@playwright/test").Page, name: string) =>
    page
      .locator("simple-whiteboard")
      .getByRole("toolbar")
      .getByRole("button", { name, exact: true })
      .focus();

  test("Enter on the chosen drawing tool adds one and moves to the board", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    await focusTool(page, "Circle");
    const circle = board
      .getByRole("toolbar")
      .getByRole("button", { name: "Circle", exact: true });

    // The first press picks the tool; the button then says what is next.
    await page.keyboard.press("Enter");
    await expect(circle).toHaveAttribute("aria-pressed", "true");
    await expect(circle).toHaveAttribute(
      "aria-describedby",
      "toolbar-draw-hint"
    );
    await expect(board.locator("#tools-tooltip")).toContainText(
      "Press Enter again"
    );
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(0);

    // The second adds a circle, selected, with the focus on the board.
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Circle added");
    await expect(board.locator("canvas")).toBeFocused();
    const before = (await selectedBox(page))!;
    await page.keyboard.press("Alt+ArrowRight");
    expect((await selectedBox(page))!.width).toBeGreaterThan(before.width);
  });

  test("Enter on the chosen text tool opens a new text for typing", async ({
    page,
  }) => {
    await openApp(page);
    await focusTool(page, "Text");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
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
    await page.keyboard.type("Hi");
    await expect
      .poll(() =>
        page.evaluate(() =>
          (document.getElementById("app") as any)
            .getItems()
            .map((item: any) => item.export().data.content)
            .join("|")
        )
      )
      .toBe("Hi");
  });

  test("tools that do not draw, and pointer clicks, add nothing", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    const toolbar = board.getByRole("toolbar");
    const count = () =>
      page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      );

    // The selection tool has nothing to draw: Enter keeps the focus.
    await focusTool(page, "Selection");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(
      toolbar.getByRole("button", { name: "Selection", exact: true })
    ).toBeFocused();
    await expect(
      toolbar.getByRole("button", { name: "Selection", exact: true })
    ).not.toHaveAttribute("aria-describedby", /.+/);

    // Clicking the chosen tool again does not draw either.
    const rect = toolbar.getByRole("button", {
      name: "Rectangle",
      exact: true,
    });
    await rect.click();
    await rect.click();
    expect(await count()).toBe(0);
  });
});
