import { test, openApp, setTool, worldToClient, expect } from "./helpers";
import type { Page } from "@playwright/test";

const rect = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
  id,
  type: "rect",
  data: { x1, y1, x2, y2, options: { strokeWidth: 2 } },
});

const board = (page: Page) => page.locator("simple-whiteboard");

const status = async (page: Page) =>
  (await board(page).locator('[role="status"]').textContent())?.trim();

const load = (page: Page, items: object[]) =>
  page.evaluate((items) => {
    const app = document.getElementById("app") as any;
    app.importItems(items);
    app.setCurrentTool("pointer");
  }, items);

const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (ids) => (document.getElementById("app") as any).setSelectedItemIds(ids),
    ids
  );

const focusCanvas = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).shadowRoot
      .querySelector("canvas")
      .focus()
  );

/** The selection's own box, as the size fields show it. */
const selectionSize = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getSelectionSize()
  );

/**
 * Where the selected items show on screen, and the part of the view the
 * panels leave uncovered, in pixels of the view.
 */
const shownSelection = (page: Page, all = false) =>
  page.evaluate((all) => {
    const app = document.getElementById("app") as any;
    const coords = app.getCoordsContext();
    const items = all ? app.getItems() : app.getSelectedItems();
    const boxes = items.map((item: any) => item.getBounds());
    const left = Math.min(...boxes.map((b: any) => b.x));
    const top = Math.min(...boxes.map((b: any) => b.y));
    const right = Math.max(...boxes.map((b: any) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b: any) => b.y + b.height));
    const from = coords.convertToCanvas(left, top);
    const to = coords.convertToCanvas(right, bottom);
    const area = app.getClearViewRect();
    return {
      inside:
        from.x >= area.left - 0.5 &&
        from.y >= area.top - 0.5 &&
        to.x <= area.right + 0.5 &&
        to.y <= area.bottom + 0.5,
    };
  }, all);

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test.describe("resizing without dragging", () => {
  test("the size fields resize the selection, as one undo step", async ({
    page,
  }) => {
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    const width = board(page).getByRole("spinbutton", { name: "Width" });
    const height = board(page).getByRole("spinbutton", { name: "Height" });
    await expect(width).toHaveValue("100");
    await expect(height).toHaveValue("60");

    await width.fill("250");
    await width.press("Enter");
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 250, height: 60 });
    await expect.poll(() => status(page)).toBe("Resized to 250 × 60");

    await height.fill("90");
    await height.press("Tab");
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 250, height: 90 });

    await page.evaluate(() => (document.getElementById("app") as any).undo());
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 250, height: 60 });
    await expect(height).toHaveValue("60");
  });

  test("a value that is not a size is refused", async ({ page }) => {
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    const width = board(page).getByRole("spinbutton", { name: "Width" });
    await width.fill("0");
    await width.press("Enter");
    await expect(width).toHaveValue("100");
    expect(await selectionSize(page)).toMatchObject({ width: 100, height: 60 });
    await expect.poll(() => status(page)).toBe("Enter a size of at least 1");
    // Said under the field too, for those who do not hear it.
    await expect(width).toHaveAttribute("aria-invalid", "true");
    await expect(width).toHaveAccessibleDescription(
      "Enter a size of at least 1"
    );
    await expect(board(page).locator(".field-error")).toBeVisible();
    // Gone once something else is typed.
    await width.fill("120");
    await expect(board(page).locator(".field-error")).toHaveCount(0);
    await expect(width).not.toHaveAttribute("aria-invalid", "true");
    await width.press("Enter");
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 120, height: 60 });
  });

  test("stepping a field with a held arrow key is announced once it stops", async ({
    page,
  }) => {
    // A fake clock (installed before the page loads, so it is opened again):
    // the "keys stopped" delay only passes when the test says so, however
    // slow the runner is between two key presses.
    await page.clock.install();
    await openApp(page);
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    // Every message the live region gets.
    await page.evaluate(() => {
      const region = (
        document.getElementById("app") as any
      ).shadowRoot.querySelector('[role="status"]') as HTMLElement;
      (window as any).said = [];
      new MutationObserver(() =>
        (window as any).said.push(region.textContent?.trim())
      ).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    const angle = board(page).getByRole("spinbutton", { name: "Rotation (°)" });
    await angle.focus();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const said = () =>
      page.evaluate(() => (window as any).said.filter((text: string) => text));
    for (let i = 0; i < 5; i++) {
      await angle.press("ArrowUp");
      await page.clock.runFor(100);
    }
    await expect(angle).toHaveValue("5");
    expect(await said()).toEqual([]);
    await page.clock.runFor(500);
    await expect.poll(said).toEqual([expect.stringMatching(/^Turned to 5°/)]);
  });

  test("a size past the world's limits is capped", async ({ page }) => {
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    const width = board(page).getByRole("spinbutton", { name: "Width" });
    await expect(width).toHaveAttribute("max", "1000000");
    await width.fill("1e300");
    await width.press("Enter");
    await expect(width).toHaveValue("1000000");
    expect(await selectionSize(page)).toMatchObject({
      width: 1000000,
      height: 60,
    });
  });

  test("what is typed stays while the board redraws, for that selection only", async ({
    page,
  }) => {
    await load(page, [
      rect("a", -300, -50, -200, 50),
      rect("b", 200, -50, 300, 50),
    ]);
    await select(page, ["a"]);
    const width = board(page).getByRole("spinbutton", { name: "Width" });
    await width.fill("250");
    // A peer's change and a hover both redraw the panel.
    await page.evaluate(() =>
      (document.getElementById("app") as any).partialItemUpdateById(
        "b",
        { x1: 210 },
        false
      )
    );
    const b = await worldToClient(page, 250, 0);
    await page.mouse.move(b.x, b.y);
    await expect(width).toHaveValue("250");
    await width.press("Enter");
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 250, height: 100 });

    // Typed, then another item selected before Enter: nothing is resized.
    await width.fill("400");
    await select(page, ["b"]);
    await width.press("Enter");
    await expect(width).toHaveValue("90");
    const widths = await page.evaluate(() =>
      (document.getElementById("app") as any)
        .getItems()
        .map((item: any) => Math.round(item.getBoundingBox().width))
    );
    expect(widths).toEqual([250, 90]);
  });

  test("a flat line has no height to set", async ({ page }) => {
    await load(page, [
      {
        id: "l",
        type: "line",
        data: { x1: 0, y1: 0, x2: 160, y2: 0, options: {} },
      },
    ]);
    await select(page, ["l"]);
    const height = board(page).getByRole("spinbutton", { name: "Height" });
    await expect(height).toBeDisabled();
    // Nor do Alt and the arrow keys move it instead.
    await focusCanvas(page);
    await page.keyboard.press("Alt+ArrowDown");
    const data = await page.evaluate(
      () =>
        (document.getElementById("app") as any).getItemById("l").export().data
    );
    expect([data.y1, data.y2]).toEqual([0, 0]);
  });

  test("flat lines selected together stretch apart, but not end to end", async ({
    page,
  }) => {
    const line = (id: string, y: number) => ({
      id,
      type: "line",
      data: { x1: 0, y1: y, x2: 160, y2: y, options: {} },
    });
    await load(page, [
      line("a", 0),
      line("b", 100),
      line("c", 300),
      { ...line("d", 300), data: { x1: 200, y1: 300, x2: 360, y2: 300 } },
    ]);
    const height = board(page).getByRole("spinbutton", { name: "Height" });
    // Their box has a height, like when dragging one of its handles.
    await select(page, ["a", "b"]);
    await expect(height).toBeEnabled();
    await height.fill("200");
    await height.press("Enter");
    const ys = () =>
      page.evaluate(() =>
        ["a", "b"].map(
          (id) =>
            (document.getElementById("app") as any).getItemById(id).export()
              .data.y1
        )
      );
    // (The box includes the strokes, so the lines end up a little inside.)
    await expect
      .poll(async () => {
        const [a, b] = await ys();
        return b - a > 190 && Math.abs(a) < 2;
      })
      .toBe(true);
    // Two lines on one row have none.
    await select(page, ["c", "d"]);
    await expect(height).toBeDisabled();
  });

  test("a circle keeps its proportions, and several items resize together", async ({
    page,
  }) => {
    await load(page, [
      {
        id: "c",
        type: "circle",
        data: { x: 0, y: 0, diameter: 80, options: {} },
      },
      rect("a", 200, 0, 300, 50),
      rect("b", 400, 0, 500, 50),
    ]);
    await select(page, ["c"]);
    const width = board(page).getByRole("spinbutton", { name: "Width" });
    const before = await page.evaluate(() =>
      (document.getElementById("app") as any).getItemById("c").getBoundingBox()
    );
    await width.fill("120");
    await width.press("Enter");
    await expect
      .poll(() => selectionSize(page))
      .toMatchObject({ width: 120, height: 120 });
    // From its top-left corner, which stays where it was.
    const after = await page.evaluate(() =>
      (document.getElementById("app") as any).getItemById("c").getBoundingBox()
    );
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);

    await select(page, ["a", "b"]);
    await expect(width).toHaveValue("300");
    await width.fill("600");
    await width.press("Enter");
    const data = await page.evaluate(() =>
      (document.getElementById("app") as any)
        .exportItems()
        .filter((item: any) => item.type === "rect")
        .map((item: any) => [item.data.x1, item.data.x2])
    );
    expect(data).toEqual([
      [200, 400],
      [600, 800],
    ]);
  });
});

test.describe("turning without dragging", () => {
  test("the angle field turns an item around its centre, as one undo step", async ({
    page,
  }) => {
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    const angle = board(page).getByRole("spinbutton", { name: "Rotation (°)" });
    await expect(angle).toHaveValue("0");
    await angle.fill("30");
    await angle.press("Enter");
    await expect.poll(() => status(page)).toBe("Turned to 30°");
    const item = await page.evaluate(() => {
      const it = (document.getElementById("app") as any).getItemById("a");
      return { rotation: it.getRotation(), box: it.getBoundingBox() };
    });
    expect(item.rotation).toBeCloseTo(30, 5);
    expect(item.box).toMatchObject({ x: 0, y: 0, width: 100, height: 60 });

    // The shorter way round, and 360 is 0.
    await angle.fill("-90");
    await angle.press("Enter");
    await expect(angle).toHaveValue("270");
    await angle.fill("360");
    await angle.press("Enter");
    await expect(angle).toHaveValue("0");

    await page.evaluate(() => (document.getElementById("app") as any).undo());
    await expect(angle).toHaveValue("270");
  });

  test("a line can be drawn at any angle", async ({ page }) => {
    await load(page, [
      {
        id: "l",
        type: "line",
        data: { x1: 0, y1: 0, x2: 100, y2: 0, options: {} },
      },
      {
        id: "back",
        type: "arrow",
        data: { x1: 300, y1: 0, x2: 200, y2: 0, options: {} },
      },
    ]);
    await select(page, ["back"]);
    const angle = board(page).getByRole("spinbutton", { name: "Rotation (°)" });
    // From its start to its end: this one points left.
    await expect(angle).toHaveValue("180");

    await select(page, ["l"]);
    await expect(angle).toHaveValue("0");
    await angle.fill("45");
    await angle.press("Enter");
    const data = await page.evaluate(
      () =>
        (document.getElementById("app") as any).getItemById("l").export().data
    );
    // Turned around its middle, still 100 long.
    expect((data.x1 + data.x2) / 2).toBeCloseTo(50, 5);
    expect((data.y1 + data.y2) / 2).toBeCloseTo(0, 5);
    expect(data.x2 - data.x1).toBeCloseTo(100 / Math.SQRT2, 5);
    expect(data.y2 - data.y1).toBeCloseTo(100 / Math.SQRT2, 5);
    // No longer flat: it now has a height to set.
    await expect(
      board(page).getByRole("spinbutton", { name: "Height" })
    ).toBeEnabled();
  });

  test("several items get no angle field", async ({ page }) => {
    await load(page, [rect("a", 0, 0, 100, 60), rect("b", 200, 0, 300, 60)]);
    await select(page, ["a", "b"]);
    await expect(
      board(page).getByRole("spinbutton", { name: "Width" })
    ).toBeVisible();
    await expect(
      board(page).getByRole("spinbutton", { name: "Rotation (°)" })
    ).toHaveCount(0);
  });
});

test.describe("drawing and panning without dragging", () => {
  test("a click with a shape tool adds the shape at its default size", async ({
    page,
  }) => {
    await setTool(page, "rect");
    const at = await worldToClient(page, 100, 50);
    await page.mouse.click(at.x, at.y);
    const item = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const [rect] = app.exportItems();
      return { data: rect.data, selected: app.getSelectedItemId() === rect.id };
    });
    expect(item.selected).toBe(true);
    // Within the pixel the pointer lands on.
    expect(Math.abs(item.data.x1 - 100)).toBeLessThanOrEqual(1);
    expect(Math.abs(item.data.y1 - 50)).toBeLessThanOrEqual(1);
    expect(item.data.x2 - item.data.x1).toBeCloseTo(160, 0);
    expect(item.data.y2 - item.data.y1).toBeCloseTo(100, 0);
  });

  test("a drag with a shape tool still sets its size", async ({ page }) => {
    await setTool(page, "rect");
    const a = await worldToClient(page, 0, 0);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y + 20, { steps: 4 });
    await page.mouse.up();
    const data = await page.evaluate(
      () => (document.getElementById("app") as any).exportItems()[0].data
    );
    expect(data.x2 - data.x1).toBeCloseTo(30, 0);
    expect(data.y2 - data.y1).toBeCloseTo(20, 0);
  });

  test("a click with the move tool brings that point to the middle", async ({
    page,
  }) => {
    await setTool(page, "move");
    const at = await worldToClient(page, 300, 150);
    await page.mouse.click(at.x, at.y);
    const offset = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const area = app.getClearViewRect();
      const p = app.getCoordsContext().convertToCanvas(300, 150);
      return {
        dx: p.x - (area.left + area.right) / 2,
        dy: p.y - (area.top + area.bottom) / 2,
      };
    });
    expect(Math.abs(offset.dx)).toBeLessThan(1);
    expect(Math.abs(offset.dy)).toBeLessThan(1);
  });

  test("fit to content shows every item, clear of the panels", async ({
    page,
  }) => {
    await load(page, [
      rect("a", -2000, -900, -1900, -800),
      rect("b", 1500, 700, 1600, 800),
    ]);
    await board(page).locator(".footer-tools .zoom-button").click();
    await board(page).locator(".zoom-fit").click();
    expect(await shownSelection(page, true)).toEqual({ inside: true });
    await expect(board(page).locator(".footer-tools .dropdown")).toBeHidden();
  });

  test("an area is exported with two clicks, one per corner", async ({
    page,
  }) => {
    await load(page, [rect("a", -50, -50, 50, 50)]);
    const menu = page.locator("simple-whiteboard-menu");
    await menu.locator(".menu-button").click();
    await menu.locator(".menu-item", { hasText: "Export" }).first().hover();
    await menu.locator(".submenu-item", { hasText: "Selected area" }).click();
    // The board takes the focus, so Enter would export from there too.
    expect(
      await page.evaluate(
        () =>
          (document.getElementById("app") as any).shadowRoot.activeElement
            ?.tagName
      )
    ).toBe("CANVAS");

    const a = await worldToClient(page, -80, -80);
    const b = await worldToClient(page, 80, 80);
    await page.mouse.click(a.x, a.y);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.mouse.click(b.x, b.y),
    ]);
    expect(download.suggestedFilename()).toMatch(/^whiteboard-area-.*\.png$/);
  });

  test("the first corner stays put if the view moves before the second click", async ({
    page,
  }) => {
    await load(page, [rect("a", -50, -50, 50, 50)]);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      (window as any).regions = [];
      app.exporter.downloadRegion = (region: object) =>
        (window as any).regions.push(region);
      app.startAreaExport();
    });
    const a = await worldToClient(page, -80, -80);
    await page.mouse.click(a.x, a.y);
    // A right click picks no corner.
    await page.mouse.click(a.x + 40, a.y + 40, { button: "right" });
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      if (!app.exporter.isSelectingArea) {
        throw new Error("the right click left the mode");
      }
    });
    await page.mouse.wheel(0, 100);
    const b = await worldToClient(page, 80, 80);
    await page.mouse.click(b.x, b.y);
    const regions = await page.evaluate(() => (window as any).regions);
    expect(regions).toHaveLength(1);
    const [region] = regions;
    // To the pixel the pointer lands on.
    expect(Math.abs(region.x + 80)).toBeLessThanOrEqual(1);
    expect(Math.abs(region.y + 80)).toBeLessThanOrEqual(1);
    expect(Math.abs(region.width - 160)).toBeLessThanOrEqual(2);
    expect(Math.abs(region.height - 160)).toBeLessThanOrEqual(2);
  });
});

test.describe("keeping what the keyboard reaches in view", () => {
  test("an item selected from the keyboard is brought into view", async ({
    page,
  }) => {
    await load(page, [rect("far", 3000, 2000, 3100, 2100)]);
    await focusCanvas(page);
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toMatch(/^Rectangle selected/);
    await expect.poll(() => shownSelection(page)).toEqual({ inside: true });
  });

  test("moving the selection from the keyboard keeps it in view", async ({
    page,
  }) => {
    await load(page, [rect("a", 0, 0, 100, 100)]);
    await focusCanvas(page);
    await page.keyboard.press("Enter");
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Shift+ArrowRight");
    }
    await expect.poll(() => shownSelection(page)).toEqual({ inside: true });
  });

  test("on a narrow board, a new text is typed clear of the options panel", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    // The board only places the text in the middle of what it knows of its
    // size: wait for it to see the resize, or a slow runner puts the text
    // where the wide board's middle was, off the narrow one.
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.getElementById("app") as any).getViewSize().width
        )
      )
      .toBe(400);
    await setTool(page, "text");
    await focusCanvas(page);
    await page.keyboard.press("Enter");
    const editor = board(page).locator("textarea");
    await expect(editor).toBeFocused();
    await page.keyboard.type("Hello");
    await expect
      .poll(async () => {
        const e = (await editor.boundingBox())!;
        const p = await board(page).locator(".tools-options").boundingBox();
        return !p || e.y >= p.y + p.height || e.y + e.height <= p.y;
      })
      .toBe(true);
  });
});

test.describe("what is announced", () => {
  test("items are named by what they are", async ({ page }) => {
    await load(page, [
      {
        id: "p",
        type: "pen",
        data: {
          path: [
            { x: 0, y: 0 },
            { x: 40, y: 30 },
          ],
          options: {},
        },
      },
    ]);
    await focusCanvas(page);
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Drawing selected, 1 of 1");
    await page.keyboard.press("Delete");
    await expect.poll(() => status(page)).toBe("Drawing deleted");
  });

  test("in French, the announcement agrees with any item", async ({ page }) => {
    await page.evaluate(() =>
      document.getElementById("app")!.setAttribute("locale", "fr")
    );
    await load(page, [
      {
        id: "arrow",
        type: "arrow",
        data: { x1: 0, y1: 0, x2: 100, y2: 0, options: {} },
      },
    ]);
    await focusCanvas(page);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => status(page))
      .toBe("Élément sélectionné : Flèche, 1 sur 1");
  });

  test("turning the selection from the context menu is announced", async ({
    page,
  }) => {
    await load(page, [rect("a", 0, 0, 100, 60)]);
    await select(page, ["a"]);
    await focusCanvas(page);
    await page.keyboard.press("Shift+F10");
    await board(page)
      .locator(".context-menu")
      .getByRole("menuitem", { name: /right/i })
      .click();
    await expect.poll(() => status(page)).toBe("Rotated");
  });
});
