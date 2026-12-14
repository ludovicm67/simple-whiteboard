import {
  test,
  openApp,
  drawShape,
  setTool,
  itemCount,
  itemTypes,
  selectedId,
  worldToClient,
  pressTab,
  expect,
} from "./helpers";

const bbox = (page: import("@playwright/test").Page, index = 0) =>
  page.evaluate(
    (i) => (document.getElementById("app") as any).getItems()[i].getBoundingBox(),
    index
  );

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("selecting an item shows the tool-options panel", async ({ page }) => {
  await drawShape(page, "rect", -100, -50, 40, 60);
  await setTool(page, "pointer");
  const c = await worldToClient(page, -30, 5);
  await page.mouse.click(c.x, c.y);

  expect(await selectedId(page)).not.toBeNull();
  await expect(page.locator("simple-whiteboard").locator(".tools-options")).toBeVisible();
});

test("dragging a selected item moves it", async ({ page }) => {
  await drawShape(page, "rect", -100, -50, 20, 50);
  const before = await bbox(page);

  await setTool(page, "pointer");
  const c = await worldToClient(page, -40, 0);
  await page.mouse.click(c.x, c.y); // select
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  const target = await worldToClient(page, 80, 90);
  await page.mouse.move(target.x, target.y, { steps: 6 });
  await page.mouse.up();

  const after = await bbox(page);
  expect(after.x).toBeGreaterThan(before.x + 50);
  expect(after.y).toBeGreaterThan(before.y + 50);
});

test("dragging a resize handle resizes the item", async ({ page }) => {
  await drawShape(page, "rect", -80, -50, 40, 40);
  const before = await bbox(page);

  await setTool(page, "pointer");
  // Select the rect first so its handles become active.
  const center = await worldToClient(page, -20, -5);
  await page.mouse.click(center.x, center.y);

  const handle = await page.evaluate(() => {
    const hs = (document.getElementById("app") as any).getItems()[0].getResizeHandles();
    return hs[hs.length - 1]; // bottom-right / point-2
  });
  const from = await worldToClient(page, handle.x, handle.y);
  const to = await worldToClient(page, handle.x + 120, handle.y + 120);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();

  const after = await bbox(page);
  expect(after.width).toBeGreaterThan(before.width + 50);
  expect(after.height).toBeGreaterThan(before.height + 50);
});

test("Backspace deletes the selected item", async ({ page }) => {
  await drawShape(page, "rect", -60, -40, 40, 40);
  await setTool(page, "pointer");
  const c = await worldToClient(page, -10, 0);
  await page.mouse.click(c.x, c.y);
  expect(await selectedId(page)).not.toBeNull();

  await page.keyboard.press("Backspace");
  expect(await itemCount(page)).toBe(0);
});

test("Delete removes texts and sticky notes too, but not while typing", async ({
  page,
}) => {
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "r", type: "rect", data: { x1: -300, y1: -40, x2: -200, y2: 40, options: {} } },
      { id: "t", type: "text", data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } } },
      { id: "s", type: "sticky", data: { x1: 100, y1: -60, x2: 220, y2: 60, content: "Note", fontSize: 16 } },
    ]);
    app.getCanvasElement().focus();
  });

  // While a text is edited, Backspace edits it.
  await page.evaluate(() => (document.getElementById("app") as any).editItem("t"));
  const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
  await expect(editor).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await expect(editor).toHaveValue("Hell");
  expect(await itemCount(page)).toBe(3);

  // Escape ends editing, with the text still selected and the focus back on
  // the board: Delete then removes everything selected.
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  expect(await selectedId(page)).toBe("t");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  expect(await itemCount(page)).toBe(0);
});

test("the text editor does not pull the focus back once left", async ({
  page,
}) => {
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "t", type: "text", data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } } },
    ]);
    app.editItem("t");
  });
  const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
  await expect(editor).toBeFocused();
  // Left for a control of the host page, without ending the editing.
  await page.evaluate(() => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
  });
  await expect(editor).not.toBeFocused();
  // Redraws (hovering, panning, …) leave the focus where it is.
  await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    for (let i = 0; i < 3; i++) {
      app.draw();
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
  await expect(editor).toBeVisible();
  await expect(editor).not.toBeFocused();
});

test("Delete leaves a text or note alone while its editor is open", async ({
  page,
}) => {
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "t", type: "text", data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } } },
      { id: "s", type: "sticky", data: { x1: 100, y1: -60, x2: 220, y2: 60, content: "Note", fontSize: 16 } },
    ]);
  });
  for (const id of ["t", "s"]) {
    // The editor stays open when the focus moves back to the board.
    await page.evaluate((id) => {
      const app = document.getElementById("app") as any;
      app.editItem(id);
      app.getCanvasElement().focus();
    }, id);
    // Backspace takes the same path, but WebKit goes back in history on one
    // that nothing prevents.
    await page.keyboard.press("Delete");
    expect(await itemCount(page)).toBe(2);
  }
});

test("an option set in the panel is its own undo step", async ({ page }) => {
  const board = page.locator("simple-whiteboard");
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "r", type: "rect", data: { x1: 0, y1: 0, x2: 80, y2: 80, options: { stroke: "#000000" } } },
    ]);
    app.setCurrentTool("pointer");
    app.setSelectedItemId("r");
  });
  const undo = board.getByRole("button", { name: "Undo" });
  await expect(undo).toHaveAttribute("aria-disabled", "true");

  await board
    .locator('[role="radiogroup"][aria-label="Stroke"] simple-whiteboard-color-select[label="Red"]')
    .click();
  // Not recorded yet, but it can already be undone.
  await expect(undo).toHaveAttribute("aria-disabled", "false");

  await board.locator(".tools-options .button-delete").click();
  expect(await itemCount(page)).toBe(0);
  // Undoing the delete brings the item back red, not black.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  const stroke = () =>
    page.evaluate(
      () =>
        (document.getElementById("app") as any).getItemById("r")?.export().data
          .options.stroke
    );
  expect(await stroke()).toBe("#ff1a40");
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await stroke()).toBe("#000000");
});

test("resizing a text keeps the side that did not move", async ({ page }) => {
  const sides = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "t", type: "text", data: { x: 0, y: 0, content: "Hello", options: { fontSize: 20 } } },
    ]);
    const item = () => app.getItemById("t");
    const resize = (grow: (box: any) => any) => {
      const before = item().getBoundingBox();
      app.partialItemUpdateById("t", item().resizeToBox(grow(before)));
      const after = item().getBoundingBox();
      return {
        left: after.x - before.x,
        right: after.x + after.width - (before.x + before.width),
      };
    };
    return {
      // Dragged from the right: the left side stays.
      fromRight: resize((b: any) => ({ ...b, width: b.width * 3, height: b.height * 3 })),
      // Dragged from the left: the right side stays.
      fromLeft: resize((b: any) => ({
        x: b.x - b.width * 2,
        y: b.y,
        width: b.width * 3,
        height: b.height * 3,
      })),
    };
  });
  expect(Math.abs(sides.fromRight.left)).toBeLessThan(0.01);
  expect(Math.abs(sides.fromLeft.right)).toBeLessThan(0.01);
});

test("the Delete button in the options panel removes the item", async ({ page }) => {
  await drawShape(page, "rect", -60, -40, 40, 40);
  await setTool(page, "pointer");
  const c = await worldToClient(page, -10, 0);
  await page.mouse.click(c.x, c.y);

  await page
    .locator("simple-whiteboard")
    .locator(".tools-options button", { hasText: "Delete" })
    .click();
  expect(await itemCount(page)).toBe(0);
});

test("z-order: bring-to-front reorders and buttons reflect the position", async ({
  page,
}) => {
  // Two non-overlapping rectangles so a click unambiguously hits one of them.
  await drawShape(page, "rect", -220, -50, -100, 50); // back  (index 0)
  await drawShape(page, "rect", 80, -50, 200, 50); // front (index 1)

  const backId = await page.evaluate(
    () => (document.getElementById("app") as any).getItems()[0].getId()
  );

  await setTool(page, "pointer");
  const c = await worldToClient(page, -160, 0);
  await page.mouse.click(c.x, c.y); // select the back rect

  // Sanity check: the selected item really is the back one.
  expect(await selectedId(page)).toBe(backId);

  const layerButtons = page.locator("simple-whiteboard").locator(".layer-button");
  // Back item: send-to-back / send-backward disabled; forward / to-front enabled.
  await expect(layerButtons.nth(0)).toBeDisabled();
  await expect(layerButtons.nth(1)).toBeDisabled();
  await expect(layerButtons.nth(3)).toBeEnabled();

  await layerButtons.nth(3).click(); // bring to front
  const order = await page.evaluate(() =>
    (document.getElementById("app") as any).getItems().map((i: any) => i.getId())
  );
  expect(order[order.length - 1]).toBe(backId);
});

test("undo / redo via keyboard shortcuts", async ({ page }) => {
  await drawShape(page, "rect", -80, -40, 40, 40);
  expect(await itemCount(page)).toBe(1);

  await page.keyboard.press("Control+z");
  expect(await itemCount(page)).toBe(0);

  await page.keyboard.press("Control+Shift+z");
  expect(await itemCount(page)).toBe(1);
});

test("undo / redo via the footer buttons", async ({ page }) => {
  await drawShape(page, "rect", -80, -40, 40, 40);

  const buttons = page.locator("simple-whiteboard").locator(".history-button");
  // Each step is checked on its own, so a failure says which one broke: the
  // drawing, the button's state, or the action itself.
  await expect
    .poll(() => itemCount(page), { message: "the rectangle was drawn" })
    .toBe(1);
  await expect(buttons.nth(0), "undo is offered").toBeEnabled();
  await buttons.nth(0).click(); // undo
  await expect
    .poll(() => itemCount(page), { message: "undo took it away" })
    .toBe(0);
  await expect(buttons.nth(1), "redo is offered").toBeEnabled();
  await buttons.nth(1).click(); // redo
  await expect
    .poll(() => itemCount(page), { message: "redo brought it back" })
    .toBe(1);
});

const clearButton = (page: import("@playwright/test").Page) =>
  // The clear tool is the last toolbar button.
  page.locator("simple-whiteboard").locator(".tools button").last();
const confirmDialog = (page: import("@playwright/test").Page) =>
  page.locator("simple-whiteboard").locator("dialog.confirm");

test("the clear tool empties the board once confirmed", async ({ page }) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  await drawShape(page, "circle", 40, -40, 140, 40);
  expect(await itemCount(page)).toBe(2);

  await clearButton(page).click();
  await expect(confirmDialog(page)).toBeVisible();
  await confirmDialog(page).getByRole("button", { name: "Clear" }).click();

  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemTypes(page)).toEqual([]);
});

test("cancelling the clear dialog keeps the board", async ({ page }) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  expect(await itemCount(page)).toBe(1);

  await clearButton(page).click();
  await confirmDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemCount(page)).toBe(1);

  // Escape dismisses it too, and still keeps everything.
  await clearButton(page).click();
  await expect(confirmDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemCount(page)).toBe(1);

  // The clear tool is a one-off action: the board goes back to the previous
  // tool. The dialog's close event lands in a later task, so poll for it.
  await expect
    .poll(() =>
      page.evaluate(() =>
        (document.getElementById("app") as any).getCurrentTool()
      )
    )
    .not.toBe("clear");
});

test("clicking outside the clear dialog cancels it", async ({ page }) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  await clearButton(page).click();
  await expect(confirmDialog(page)).toBeVisible();

  // Well away from the panel, i.e. on the backdrop.
  await page.mouse.click(60, 60);
  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemCount(page)).toBe(1);
});

test("clicks and drags inside the clear dialog keep it open", async ({
  page,
}) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  await clearButton(page).click();
  const box = (await confirmDialog(page).boundingBox())!;

  // The panel's own padding is not the backdrop.
  await page.mouse.click(box.x + 6, box.y + 6);
  await expect(confirmDialog(page)).toBeVisible();

  // Selecting the message and releasing outside must not dismiss it either.
  await page.mouse.move(box.x + 30, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x - 120, box.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect(confirmDialog(page)).toBeVisible();
});

test("clearing an empty board does not ask", async ({ page }) => {
  expect(await itemCount(page)).toBe(0);
  await clearButton(page).click();
  await expect(confirmDialog(page)).toBeHidden();
});

test("skip-clear-confirmation clears without asking", async ({ page }) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  await drawShape(page, "circle", 40, -40, 140, 40);
  expect(await itemCount(page)).toBe(2);

  await page.evaluate(() =>
    document
      .getElementById("app")!
      .setAttribute("skip-clear-confirmation", "")
  );
  await clearButton(page).click();

  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemCount(page)).toBe(0);

  // Removing the attribute brings the confirmation back.
  await drawShape(page, "rect", -60, -20, 20, 40);
  await page.evaluate(() =>
    document.getElementById("app")!.removeAttribute("skip-clear-confirmation")
  );
  await clearButton(page).click();
  await expect(confirmDialog(page)).toBeVisible();
  await confirmDialog(page).getByRole("button", { name: "Cancel" }).click();
  expect(await itemCount(page)).toBe(1);
});

test("the clear dialog is operable with the keyboard alone", async ({
  page,
}) => {
  await drawShape(page, "rect", -120, -40, -20, 40);
  await clearButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(confirmDialog(page)).toBeVisible();

  // Focus starts on the safe choice, and Tab reaches the destructive one.
  await expect(
    confirmDialog(page).getByRole("button", { name: "Cancel" })
  ).toBeFocused();
  await pressTab(page);
  await expect(
    confirmDialog(page).getByRole("button", { name: "Clear" })
  ).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(confirmDialog(page)).toBeHidden();
  expect(await itemCount(page)).toBe(0);
});

test("shortcuts are ignored while focus is outside the board", async ({
  page,
}) => {
  await drawShape(page, "rect", -60, -40, 40, 40);
  await setTool(page, "pointer");
  const c = await worldToClient(page, -10, 0);
  await page.mouse.click(c.x, c.y);
  expect(await selectedId(page)).not.toBeNull();

  // Hand focus to a control of the host page, outside the component.
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "host-button";
    button.textContent = "Host";
    document.body.append(button);
    button.focus();
  });
  // Checked after each key: a Delete followed by an undo would cancel out.
  await page.keyboard.press("Delete");
  expect(await itemCount(page)).toBe(1);
  // Undoing would remove the rectangle, the last change on the board.
  await page.keyboard.press("ControlOrMeta+z");
  expect(await itemCount(page)).toBe(1);
});

test("releasing a drag over the toolbar still ends it", async ({ page }) => {
  await setTool(page, "rect");
  const a = await worldToClient(page, -150, -100);
  const toolbar = (await page
    .locator("simple-whiteboard")
    .locator(".tools")
    .boundingBox())!;
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(toolbar.x + toolbar.width / 2, toolbar.y + 10, {
    steps: 6,
  });
  await page.mouse.up();
  const ended = await bbox(page);

  // Moving back over the canvas with the button up must not keep drawing.
  await page.mouse.move(a.x + 200, a.y + 200, { steps: 6 });
  expect(await bbox(page)).toEqual(ended);
  expect(await itemCount(page)).toBe(1);
  expect(
    await page.evaluate(() => (document.getElementById("app") as any).canUndo())
  ).toBe(true);
});

test("an item that fails to draw does not stop the others", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await drawShape(page, "rect", -200, -100, -120, -20);
  await drawShape(page, "rect", 20, 20, 100, 100);

  const drawn = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    const [broken, healthy] = app.getItems();
    broken.draw = () => {
      throw new Error("broken item");
    };
    let count = 0;
    const draw = healthy.draw.bind(healthy);
    healthy.draw = (context: unknown) => {
      count++;
      draw(context);
    };
    app.draw();
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    app.draw();
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    return count;
  });

  expect(drawn).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("a stylus is captured for the whole gesture, like a mouse", async ({
  page,
}) => {
  const captured = await page.evaluate(() => {
    const canvas = (document.getElementById("app") as any).getCanvasElement();
    const ids: number[] = [];
    canvas.setPointerCapture = (id: number) => ids.push(id);
    for (const [pointerId, pointerType] of [
      [2, "pen"],
      [3, "touch"],
    ] as const) {
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId,
          pointerType,
          bubbles: true,
          composed: true,
        })
      );
    }
    return ids;
  });
  expect(captured).toEqual([2]);
});

test("a cancelled touch ends the gesture", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "touch events are built in Chromium only");
  const interacting = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.setCurrentTool("pen");
    const canvas = app.getCanvasElement() as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const touch = new Touch({
      identifier: 1,
      target: canvas,
      clientX: rect.left + 100,
      clientY: rect.top + 100,
    });
    const fire = (type: string, touches: Touch[]) =>
      canvas.dispatchEvent(
        new TouchEvent(type, {
          touches,
          targetTouches: touches,
          changedTouches: [touch],
          bubbles: true,
          cancelable: true,
        })
      );
    fire("touchstart", [touch]);
    const during = app.isInteracting();
    fire("touchcancel", []);
    return [during, app.isInteracting()];
  });
  expect(interacting).toEqual([true, false]);
});

test.describe("a second finger makes it a pinch", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "touch events are built in Chromium only"
  );

  /**
   * Run touch steps on the canvas: each step lists the fingers down (id and
   * canvas position) and which of them changed.
   */
  const touches = (
    page: import("@playwright/test").Page,
    tool: string,
    steps: [string, [number, number, number][], number[]][],
    zoom?: number
  ) =>
    page.evaluate(
      ({ tool, steps, zoom }) => {
        const app = document.getElementById("app") as any;
        app.setCurrentTool(tool);
        if (zoom) {
          app.setZoom(zoom);
        }
        const before = app.getCoordsContext().getCoords();
        const canvas = app.getCanvasElement() as HTMLCanvasElement;
        const rect = canvas.getBoundingClientRect();
        const last = new Map<number, Touch>();
        for (const [type, down, changed] of steps) {
          const list = down.map(([id, x, y]) => {
            const t = new Touch({
              identifier: id,
              target: canvas,
              clientX: rect.left + x,
              clientY: rect.top + y,
            });
            last.set(id, t);
            return t;
          });
          canvas.dispatchEvent(
            new TouchEvent(type, {
              touches: list,
              targetTouches: list,
              changedTouches: changed.map((id) => last.get(id)!),
              bubbles: true,
              cancelable: true,
            })
          );
        }
        return {
          items: app.exportItems().length,
          tool: app.getCurrentTool(),
          interacting: app.isInteracting(),
          pan: {
            x: app.getCoordsContext().getCoords().x - before.x,
            y: app.getCoordsContext().getCoords().y - before.y,
          },
          zoom: app.getCoordsContext().getZoom(),
        };
      },
      { tool, steps, zoom }
    );

  for (const tool of ["rect", "pen", "text", "sticky"]) {
    test(`with the ${tool} tool, a pinch draws nothing`, async ({ page }) => {
      const result = await touches(page, tool, [
        ["touchstart", [[0, 600, 400]], [0]],
        ["touchstart", [[0, 600, 400], [1, 700, 400]], [1]],
        ["touchmove", [[0, 560, 400], [1, 760, 400]], [0, 1]],
        ["touchend", [[1, 760, 400]], [0]],
        ["touchmove", [[1, 700, 300]], [1]],
        ["touchend", [], [1]],
      ]);
      expect(result.items).toBe(0);
      expect(result.tool).toBe(tool);
      expect(result.interacting).toBe(false);
      expect(result.zoom).toBeGreaterThan(1);
      // Nothing to undo either.
      expect(
        await page.evaluate(() => (document.getElementById("app") as any).canUndo())
      ).toBe(false);
    });
  }

  test("with the eraser, a pinch erases nothing", async ({ page }) => {
    // A stroke right under the first finger.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const at = app.getCoordsContext().convertFromCanvas(600, 400);
      app.importItems([
        {
          id: "s",
          type: "pen",
          data: {
            path: [
              { x: at.x - 50, y: at.y },
              { x: at.x + 50, y: at.y },
            ],
            options: { size: 8 },
          },
        },
      ]);
    });
    const result = await touches(page, "eraser", [
      ["touchstart", [[0, 600, 400]], [0]],
      ["touchstart", [[0, 600, 400], [1, 700, 400]], [1]],
      ["touchmove", [[0, 560, 400], [1, 760, 400]], [0, 1]],
      ["touchend", [], [0, 1]],
    ]);
    expect(result.items).toBe(1);
    expect(result.tool).toBe("eraser");
    expect(
      await page.evaluate(() => (document.getElementById("app") as any).canUndo())
    ).toBe(false);
  });

  test("with the move tool, a two-finger pan does not jump on release", async ({
    page,
  }) => {
    // At the zoom limit, where the pinch leaves the zoom as it was.
    const result = await touches(
      page,
      "move",
      [
        ["touchstart", [[0, 600, 400], [1, 700, 400]], [0, 1]],
        ["touchmove", [[0, 650, 400], [1, 750, 400]], [0, 1]],
        ["touchmove", [[0, 700, 400], [1, 800, 400]], [0, 1]],
        ["touchend", [], [0, 1]],
      ],
      4
    );
    expect(result.zoom).toBe(4);
    expect(result.pan.x).toBeCloseTo(100, 0);
    expect(result.pan.y).toBeCloseTo(0, 0);
  });
});

test.describe("a text left empty", () => {
  const canUndo = (page: import("@playwright/test").Page) =>
    page.evaluate(() => (document.getElementById("app") as any).canUndo());

  test("is removed when Escape ends its editing, with nothing to undo", async ({
    page,
  }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
    await expect(editor).toBeFocused();
    // Typed, then erased again.
    await page.keyboard.type("ab");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");
    await expect.poll(() => itemCount(page)).toBe(0);
    expect(await canUndo(page)).toBe(false);
    // Said, since it is not seen go.
    await expect
      .poll(async () =>
        (
          await page
            .locator("simple-whiteboard")
            .locator('[role="status"]')
            .textContent()
        )?.trim()
      )
      .toMatch(/^Text deleted/);
  });

  test("is removed when Tab moves on from its editor", async ({ page }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect.poll(() => itemCount(page)).toBe(0);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toHaveCount(0);
  });

  test("is removed when another tool is picked, or another item selected", async ({
    page,
  }) => {
    await page.evaluate(() =>
      (document.getElementById("app") as any).importItems([
        {
          id: "r",
          type: "rect",
          data: { x1: 200, y1: 0, x2: 300, y2: 60, options: {} },
        },
      ])
    );
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    // The text tool has handed over to the selection tool: another one.
    await setTool(page, "rect");
    await expect.poll(() => itemTypes(page)).toEqual(["rect"]);

    await setTool(page, "text");
    await page.mouse.click(at.x, at.y);
    await page.evaluate(() =>
      (document.getElementById("app") as any).setSelectedItemId("r")
    );
    await expect.poll(() => itemTypes(page)).toEqual(["rect"]);
  });

  test("is removed without cutting short a drag that ends its editing", async ({
    page,
  }) => {
    await page.evaluate(() =>
      (document.getElementById("app") as any).importItems([
        {
          id: "r",
          type: "rect",
          data: { x1: 200, y1: 0, x2: 300, y2: 60, options: {} },
        },
      ])
    );
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    // Drag the rectangle: selecting it ends the text's editing mid-drag.
    const from = await worldToClient(page, 250, 30);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 20, { steps: 4 });
    await page.mouse.move(from.x + 80, from.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => itemTypes(page)).toEqual(["rect"]);
    const x1 = () =>
      page.evaluate(
        () => (document.getElementById("app") as any).exportItems()[0].data.x1
      );
    expect(await x1()).not.toBe(200);
    // One undo takes back the whole drag, and the text does not come back.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await x1()).toBe(200);
    expect(await itemTypes(page)).toEqual(["rect"]);
    expect(await canUndo(page)).toBe(false);
  });

  test("undo brings back what it said before it was emptied", async ({
    page,
  }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    await page.keyboard.type("abc");
    await page.keyboard.press("Escape");
    // Opened again, emptied, and closed by a click on the board, which
    // records the emptying before the editing ends.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.editItem(app.getItems()[0].getId());
    });
    const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
    await expect(editor).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
    const away = await worldToClient(page, -300, -200);
    await page.mouse.click(away.x, away.y);
    await expect.poll(() => itemCount(page)).toBe(0);
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(
      await page.evaluate(() =>
        (document.getElementById("app") as any)
          .exportItems()
          .map((i: any) => i.data.content)
      )
    ).toEqual(["abc"]);
    // Adding it and typing were one step.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await itemCount(page)).toBe(0);
    expect(await canUndo(page)).toBe(false);
  });

  test("undone while still empty, redo does not add it back", async ({
    page,
  }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await itemCount(page)).toBe(0);
    expect(
      await page.evaluate(() => (document.getElementById("app") as any).canRedo())
    ).toBe(false);
  });

  test("an open text is in the export", async ({ page }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    await page.keyboard.type("Exported");
    // Drawn on another canvas while its editor is open on the board.
    const drawn = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const item = app.getItems()[0];
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      let text = "";
      const fillText = ctx.fillText.bind(ctx);
      ctx.fillText = (t: string, x: number, y: number) => {
        text += t;
        fillText(t, x, y);
      };
      item.draw({ canvas: ctx, coords: app.getCoordsContext() });
      return text;
    });
    expect(drawn).toBe("Exported");
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeVisible();
  });

  test("a text with words is kept", async ({ page }) => {
    await setTool(page, "text");
    const at = await worldToClient(page, 0, 0);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeFocused();
    await page.keyboard.type("Hi");
    await page.keyboard.press("Escape");
    // Editing has ended (the blank-text check runs then).
    await expect(
      page.locator("#simple-whiteboard-text-tool-edit-zone")
    ).toBeHidden();
    expect(await itemTypes(page)).toEqual(["text"]);
    expect(await canUndo(page)).toBe(true);
  });
});
