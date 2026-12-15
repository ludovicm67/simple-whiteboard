import { test, openApp, pressTab, expect } from "./helpers";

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
  test("Enter with a shape tool adds one in the middle of the view, clear of the panels", async ({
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
      const area = app.getClearViewRect();
      const center = app
        .getCoordsContext()
        .convertFromCanvas(
          (area.left + area.right) / 2,
          (area.top + area.bottom) / 2
        );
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

  test("Enter with the pen draws a stroke traced with the arrow keys", async ({
    page,
  }) => {
    await openApp(page);
    await focusCanvas(page, "pen");
    const stroke = () =>
      page.evaluate(() => {
        const app = document.getElementById("app") as any;
        const area = app.getClearViewRect();
        const center = app
          .getCoordsContext()
          .convertFromCanvas(
            (area.left + area.right) / 2,
            (area.top + area.bottom) / 2
          );
        const items = app.getItems();
        const path = items.at(-1)?.export().data.path ?? [];
        return {
          count: items.length,
          interacting: app.isInteracting(),
          start: path[0] && {
            x: path[0].x - center.x,
            y: path[0].y - center.y,
          },
          end: path.at(-1) && {
            x: path.at(-1).x - center.x,
            y: path.at(-1).y - center.y,
          },
          points: path.length,
        };
      });

    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toContain("arrow keys draw");
    expect(await stroke()).toMatchObject({
      count: 1,
      interacting: true,
      start: { x: 0, y: 0 },
    });

    // Right 5 steps, down with Shift once, then diagonally with two keys.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("ArrowRight");
    }
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.down("ArrowLeft");
    await page.keyboard.down("ArrowUp");
    await page.keyboard.up("ArrowUp");
    await page.keyboard.up("ArrowLeft");
    // 30 right, 30 down, 6 left, then (with Up held too) one diagonal step
    // of 6 up and left. The stroke gets its new points once a frame: wait
    // for the last ones.
    const d = 6 / Math.SQRT2;
    await expect
      .poll(async () => (await stroke()).end?.x)
      .toBeCloseTo(30 - 6 - d, 0);
    const drawn = await stroke();
    expect(drawn.end!.y).toBeCloseTo(30 - d, 0);
    expect(drawn.points).toBeGreaterThan(20);

    // Undo waits for the stroke to end.
    await page.keyboard.press("ControlOrMeta+z");
    expect((await stroke()).count).toBe(1);

    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Drawing added");
    expect((await stroke()).interacting).toBe(false);

    // One undo step.
    await page.keyboard.press("ControlOrMeta+z");
    expect((await stroke()).count).toBe(0);

    // Escape takes a stroke back; Space ends one too.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Escape");
    expect(await stroke()).toMatchObject({ count: 0, interacting: false });
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press(" ");
    expect(await stroke()).toMatchObject({ count: 1, interacting: false });
  });

  test("a stroke drawn with the keyboard pans the view at its edge, and ends with a click", async ({
    page,
  }) => {
    await openApp(page);
    await focusCanvas(page, "pen");
    const view = () =>
      page.evaluate(() =>
        (document.getElementById("app") as any).getCoordsContext().getCoords()
      );
    const before = await view();
    await page.keyboard.press("Enter");
    // Far more than half the view's width to the right.
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Shift+ArrowRight");
    }
    const after = await view();
    expect(after.x).toBeLessThan(before.x);
    // Every step drew, the ones that panned too (once the last frame gave
    // the stroke its points).
    await expect
      .poll(() =>
        page.evaluate(() => {
          const app = document.getElementById("app") as any;
          const path = app.getItems()[0].export().data.path;
          return path.at(-1).x - path[0].x;
        })
      )
      .toBeCloseTo(40 * 30, 0);
    expect(
      await page.evaluate(() =>
        (document.getElementById("app") as any).isInteracting()
      )
    ).toBe(true);

    // A press of the pointer ends it, and draws the next stroke.
    const canvas = page.locator("simple-whiteboard canvas");
    await canvas.click({ position: { x: 50, y: 300 } });
    expect(
      await page.evaluate(() => {
        const app = document.getElementById("app") as any;
        return [app.getItems().length, app.isInteracting()];
      })
    ).toEqual([2, false]);
  });

  test("Enter on the chosen pen says how to draw, and starts a stroke", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    await board
      .getByRole("toolbar")
      .getByRole("button", { name: "Draw", exact: true })
      .focus();
    await page.keyboard.press("Enter");
    await expect(board.locator("#tools-tooltip")).toContainText(
      "with the arrow keys"
    );
    await expect(board.locator("#toolbar-draw-hint")).toHaveText(
      /with the arrow keys/
    );
    await page.keyboard.press("Enter");
    await expect(board.locator("canvas")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Drawing added");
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

  test("a click from assistive technology counts as the keyboard", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    // Such a click may report a click count like a mouse, but no pointer
    // presses the button first.
    const atClick = (selector: string) =>
      page.evaluate((selector) => {
        const root = (document.getElementById("app") as any).shadowRoot;
        const target =
          root.querySelector(selector) ??
          root
            .querySelector("simple-whiteboard-menu")
            ?.shadowRoot?.querySelector(selector);
        target.dispatchEvent(
          new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })
        );
      }, selector);
    const circle = board
      .getByRole("toolbar")
      .getByRole("button", { name: "Circle", exact: true });
    await circle.focus();
    await atClick('.tools button[aria-label="Circle"]');
    await expect(circle).toHaveAttribute("aria-pressed", "true");
    await atClick('.tools button[aria-label="Circle"]');
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.getElementById("app") as any).getItems().length
        )
      )
      .toBe(1);

    // The main menu opens with the focus on its first entry.
    await atClick(".menu-button");
    await expect(
      board.locator("simple-whiteboard-menu").getByRole("menuitem").first()
    ).toBeFocused();
  });

  test("the keyboard hint wraps inside a narrow board, in a long language", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    // The circle's button, found by its English name before switching.
    const circle = await board
      .getByRole("toolbar")
      .getByRole("button", { name: "Circle", exact: true })
      .elementHandle();
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.style.width = "320px";
      app.setAttribute("locale", "de");
    });
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.getElementById("app") as any).getViewSize().width
        )
      )
      .toBe(320);
    await circle!.focus();
    await page.keyboard.press("Enter");
    const tooltip = board.locator("#tools-tooltip");
    await expect(tooltip).toBeVisible();
    await expect
      .poll(() => circle!.getAttribute("aria-describedby"))
      .toBe("toolbar-draw-hint");
    const t = (await tooltip.boundingBox())!;
    const b = (await board.boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(b.x);
    expect(t.x + t.width).toBeLessThanOrEqual(b.x + b.width);
    // Every line of it is shown: nothing is cut off inside the tooltip.
    expect(
      await tooltip.evaluate((el) => el.scrollWidth <= el.clientWidth)
    ).toBe(true);
  });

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

test.describe("fixes from the fourth review", () => {
  test("Alt+arrow keys never leave the page, even when nothing can be resized", async ({
    page,
  }) => {
    await openApp(page);
    // An eraser stroke from an older board cannot be resized.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "e",
          type: "eraser",
          data: {
            path: [
              { x: 0, y: 0 },
              { x: 50, y: 20 },
            ],
            options: {},
          },
        },
      ]);
      app.setSelectedItemId("e");
      (window as any).prevented = [];
      document.addEventListener("keydown", (e) =>
        (window as any).prevented.push(e.defaultPrevented)
      );
    });
    await focusCanvas(page, "pointer");
    await page.keyboard.press("Alt+ArrowLeft");
    // The arrow's keydown (the first one is Alt's own).
    expect(await page.evaluate(() => (window as any).prevented.at(-1))).toBe(
      true
    );
    expect(page.url()).toContain("/app.html");
  });

  test("moving with the arrow keys is announced once the keys stop", async ({
    page,
  }) => {
    // A fake clock: the 500 ms "keys stopped" delay only passes when the test
    // says so, however slow the runner is between two key presses.
    await page.clock.install();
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
    // Recorded in the page, so no message can be lost on the way out.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const region = app.shadowRoot.querySelector('[role="status"]');
      (window as any).said = [];
      new MutationObserver(() =>
        (window as any).said.push(region.textContent.trim())
      ).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const said = () =>
      page.evaluate(() =>
        (window as any).said.map((s: string) => s.replace("\u200b", ""))
      );
    // Held down: one message, after the last repeat.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("ArrowRight");
      await page.clock.runFor(100);
    }
    expect(await said()).toEqual([]);
    await page.clock.runFor(500);
    await expect.poll(said).toEqual(["Selection moved"]);
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Alt+ArrowRight");
      await page.clock.runFor(100);
    }
    await page.clock.runFor(500);
    await expect
      .poll(said)
      .toEqual([
        "Selection moved",
        expect.stringMatching(/^Resized to \d+ × 60$/),
      ]);
  });

  test("Delete only deletes from the board or the options panel, and keeps the focus", async ({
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
      app.setCurrentTool("pointer");
      app.setSelectedItemId("r");
    });
    const board = page.locator("simple-whiteboard");
    const count = () =>
      page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      );

    // From the toolbar or the menu button: nothing is deleted.
    await board.getByRole("toolbar").getByRole("button").first().focus();
    await page.keyboard.press("Delete");
    await page.locator("simple-whiteboard-menu .menu-button").focus();
    await page.keyboard.press("Delete");
    expect(await count()).toBe(1);

    // From a swatch in the options panel: deleted, and the focus goes to the
    // board rather than to the page.
    await board
      .getByRole("radiogroup")
      .first()
      .getByRole("radio")
      .first()
      .focus();
    await page.keyboard.press("Delete");
    expect(await count()).toBe(0);
    await expect(board.locator("canvas")).toBeFocused();

    // Undo brings it back; cutting it from the panel keeps the focus too.
    await page.keyboard.press("ControlOrMeta+z");
    await page.evaluate(() =>
      (document.getElementById("app") as any).setSelectedItemId("r")
    );
    await board
      .getByRole("radiogroup")
      .first()
      .getByRole("radio")
      .first()
      .focus();
    await page.keyboard.press("Backspace");
    await expect(board.locator("canvas")).toBeFocused();
  });

  test("a small selected item can still be moved by its middle", async ({
    page,
  }) => {
    await openApp(page);
    // 60 units at 25% is 15 pixels, in the middle of the view.
    const at = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setZoom(0.25);
      const size = app.getViewSize();
      const c = app
        .getCoordsContext()
        .convertFromCanvas(size.width / 2, size.height / 2);
      app.importItems([
        {
          id: "r",
          type: "rect",
          data: {
            x1: c.x - 30,
            y1: c.y - 30,
            x2: c.x + 30,
            y2: c.y + 30,
            options: {},
          },
        },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("r");
      const r = app.getCanvasElement().getBoundingClientRect();
      return {
        x: r.left + size.width / 2,
        y: r.top + size.height / 2,
        wx: c.x - 30,
      };
    });
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 40, at.y + 20, { steps: 4 });
    await page.mouse.up();
    const box = (await selectedBox(page))!;
    expect(box.width).toBeCloseTo(60);
    expect(box.height).toBeCloseTo(60);
    expect(box.x).toBeCloseTo(at.wx + 160);
  });
});

test.describe("shortcuts", () => {
  const loadTwo = (page: import("@playwright/test").Page) =>
    page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems(
        ["a", "b"].map((id, i) => ({
          id,
          type: "rect",
          data: { x1: i * 100, y1: 0, x2: i * 100 + 50, y2: 50, options: {} },
        }))
      );
      app.setSelectedItemId("b");
    });
  const order = (page: import("@playwright/test").Page) =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => item.getId())
    );

  test("Ctrl/Cmd+Y redoes", async ({ page }) => {
    await openApp(page);
    await loadTwo(page);
    await focusCanvas(page, "pointer");
    await page.keyboard.press("Delete");
    await expect.poll(() => order(page)).toEqual(["a"]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => order(page)).toEqual(["a", "b"]);
    await page.keyboard.press("ControlOrMeta+y");
    await expect.poll(() => order(page)).toEqual(["a"]);
  });

  test("the arrow keys move the selection by 1, or 10 with Shift", async ({
    page,
  }) => {
    await openApp(page);
    await loadTwo(page);
    await focusCanvas(page, "pointer");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => selectedBox(page)).toMatchObject({ x: 101, y: 0 });
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => selectedBox(page)).toMatchObject({ x: 101, y: 1 });
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(() => selectedBox(page)).toMatchObject({ x: 91, y: 1 });
    await page.keyboard.press("Shift+ArrowUp");
    await expect.poll(() => selectedBox(page)).toMatchObject({ x: 91, y: -9 });
  });

  test("Ctrl/Cmd+[ sends backward, with Shift to the back", async ({
    page,
  }) => {
    await openApp(page);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems(
        ["a", "b", "c"].map((id, i) => ({
          id,
          type: "rect",
          data: { x1: i * 100, y1: 0, x2: i * 100 + 50, y2: 50, options: {} },
        }))
      );
      app.setSelectedItemId("c");
    });
    await focusCanvas(page, "pointer");
    await page.keyboard.press("ControlOrMeta+[");
    await expect.poll(() => order(page)).toEqual(["a", "c", "b"]);
    await page.keyboard.press("ControlOrMeta+Shift+[");
    await expect.poll(() => order(page)).toEqual(["c", "a", "b"]);
  });

  test("the context menu key opens the actions menu", async ({ page }) => {
    await openApp(page);
    await loadTwo(page);
    await focusCanvas(page, "pointer");
    await page.keyboard.press("ContextMenu");
    const menu = page.locator("simple-whiteboard").locator(".context-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  });
});
