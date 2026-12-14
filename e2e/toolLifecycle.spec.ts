import type { Page } from "@playwright/test";
import { test, openApp, drawShape, itemCount, expect } from "./helpers";

/** A rectangle item, as `importItems()` takes it. */
const RECT = {
  id: "r",
  type: "rect",
  data: { x1: -60, y1: -40, x2: 60, y2: 40, options: {} },
};

/** The board's tool state. */
const toolState = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    return {
      current: app.getCurrentTool(),
      previous: app.getPreviousTool(),
    };
  });

/** The toolbar button of a tool, by its label. */
const toolButton = (page: Page, name: string) =>
  page
    .locator("simple-whiteboard")
    .getByRole("toolbar")
    .getByRole("button", { name, exact: true });

/** The clear confirmation dialog. */
const confirmDialog = (page: Page) =>
  page.locator("simple-whiteboard").locator("dialog.confirm");

test.describe("ready", () => {
  test("fires once the tools have registered, with the default tool active", async ({
    page,
  }) => {
    // `ready` does not bubble, but a capture listener on the document sees it.
    await page.addInitScript((item) => {
      document.addEventListener(
        "ready",
        (e) => {
          const app = e.target as any;
          app.importItems([item]);
          (window as any).atReady = {
            items: app.getItems().length,
            tool: app.getCurrentTool(),
          };
        },
        true
      );
    }, RECT);
    await openApp(page);

    expect(await page.evaluate(() => (window as any).atReady)).toEqual({
      items: 1,
      tool: "pointer",
    });
    await expect(toolButton(page, "Selection")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("a board made by a script takes the tool asked for before it was ready", async ({
    page,
  }) => {
    await openApp(page);
    const state = await page.evaluate(async (item) => {
      const board = document.createElement("simple-whiteboard") as any;
      const tools = document.createElement("simple-whiteboard--tool-defaults");
      tools.slot = "tools";
      board.appendChild(tools);
      // Before the board is in the page: applied once its tools are there.
      board.setCurrentTool("pen");
      const ready = new Promise<void>((resolve) =>
        board.addEventListener("ready", () => {
          board.importItems([item]);
          resolve();
        })
      );
      document.body.appendChild(board);
      await ready;
      const result = {
        items: board.getItems().length,
        tool: board.getCurrentTool(),
      };
      board.remove();
      return result;
    }, RECT);
    expect(state).toEqual({ items: 1, tool: "pen" });
  });
});

test("an undefined element in the tools slot holds ready back 10 s at most", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "warning") warnings.push(m.text());
  });
  const start = new Date("2026-01-01T00:00:00");
  await page.clock.install({ time: start });
  await page.goto("/app.html");
  await page.evaluate(() =>
    customElements.whenDefined("simple-whiteboard--tool-defaults")
  );
  // Time stands still from here: it only moves when the test says so.
  await page.clock.pauseAt(new Date(start.getTime() + 10 * 60_000));
  await page.evaluate(() => {
    const board = document.createElement("simple-whiteboard") as any;
    board.id = "late";
    board.innerHTML = `<simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>
      <simple-whiteboard--tool-rectt slot="tools"></simple-whiteboard--tool-rectt>`;
    (window as any).lateReady = false;
    board.addEventListener("ready", () => ((window as any).lateReady = true));
    document.body.appendChild(board);
  });
  const ready = () => page.evaluate(() => (window as any).lateReady);

  await page.clock.runFor(9_000);
  expect(await ready()).toBe(false);
  await page.clock.runFor(1_500);
  await expect.poll(ready).toBe(true);
  expect(warnings.join("\n")).toContain("simple-whiteboard--tool-rectt");
  expect(
    await page.evaluate(() =>
      (document.getElementById("late") as any).getCurrentTool()
    )
  ).toBe("pointer");

  // Defined later, it registers as any tool added after ready does.
  const registered = await page.evaluate(() => {
    const board = document.getElementById("late") as any;
    const Rect = customElements.get("simple-whiteboard--tool-rect") as any;
    customElements.define(
      "simple-whiteboard--tool-rectt",
      class extends Rect {}
    );
    const late = board.querySelector("simple-whiteboard--tool-rectt");
    return board.getToolInstance("rect") === late.getTool();
  });
  expect(registered).toBe(true);
});

test.describe("setCurrentTool", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("ignores a tool that does not exist", async ({ page }) => {
    const warnings: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "warning") warnings.push(m.text());
    });
    const before = await toolState(page);
    const result = await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("nope")
    );
    expect(result).toBe(false);
    expect(await toolState(page)).toEqual(before);
    await expect.poll(() => warnings.join("\n")).toContain('"nope"');
  });

  test("picking the active tool again changes nothing", async ({ page }) => {
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setCurrentTool("rect");
      (window as any).toolEvents = 0;
      app.addEventListener("tool-updated", () => (window as any).toolEvents++);
      app.setCurrentTool("rect");
    });
    expect(await toolState(page)).toEqual({
      current: "rect",
      previous: "pointer",
    });
    expect(await page.evaluate(() => (window as any).toolEvents)).toBe(0);
  });
});

test.describe("the clear tool", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("never stays the active tool", async ({ page }) => {
    // Right after load, with no tool picked before it.
    await page.evaluate(
      (item) => (document.getElementById("app") as any).importItems([item]),
      RECT
    );
    await toolButton(page, "Clear whiteboard").click();
    await expect(confirmDialog(page)).toBeVisible();
    expect((await toolState(page)).current).toBe("pointer");
    await confirmDialog(page).getByRole("button", { name: "Clear" }).click();
    await expect(confirmDialog(page)).toBeHidden();
    expect(await itemCount(page)).toBe(0);
    expect((await toolState(page)).current).toBe("pointer");
    await expect(toolButton(page, "Selection")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("cancelled, it keeps the selection", async ({ page }) => {
    await drawShape(page, "rect", -120, -40, -20, 40);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setCurrentTool("pointer");
      app.setSelectedItemId(app.getItems()[0].getId());
    });
    const selected = () =>
      page.evaluate(() =>
        (document.getElementById("app") as any)
          .getSelectedItems()
          .map((item: any) => item.getId())
      );
    const before = await selected();
    expect(before).toHaveLength(1);

    await toolButton(page, "Clear whiteboard").click();
    await confirmDialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog(page)).toBeHidden();
    expect(await selected()).toEqual(before);
    expect(await toolState(page)).toEqual({
      current: "pointer",
      previous: "rect",
    });
  });
});

test("cancelling the clear dialog keeps the text being edited", async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "t",
        type: "text",
        data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } },
      },
    ]);
    app.editItem("t");
  });
  const editor = page.locator("#simple-whiteboard-text-tool-edit-zone");
  await expect(editor).toBeFocused();

  await toolButton(page, "Clear whiteboard").click();
  await confirmDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(confirmDialog(page)).toBeHidden();
  await expect(editor).toBeVisible();
  expect(await itemCount(page)).toBe(1);
});

test.describe("tool elements", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("leave the board when removed, and come back when added again", async ({
    page,
  }) => {
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("pen")
    );
    const pen = await page.evaluateHandle(
      () => document.querySelector("simple-whiteboard--tool-pen")!
    );
    const parent = await pen.evaluateHandle((el) => el.parentElement!);

    await pen.evaluate((el) => el.remove());
    await expect(toolButton(page, "Draw")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => !!(document.getElementById("app") as any).getToolInstance("pen")
      )
    ).toBe(false);
    // It was the active tool: the default one takes over.
    expect((await toolState(page)).current).toBe("pointer");

    await parent.evaluate((el, tool) => el.appendChild(tool), pen);
    await expect(toolButton(page, "Draw")).toHaveCount(1);
    await toolButton(page, "Draw").click();
    expect((await toolState(page)).current).toBe("pen");
  });

  test("work once placed in a board, and in the next one when moved", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const result = await page.evaluate(async () => {
      // Outside any board: nothing to register with, and no error.
      const tool = document.createElement(
        "simple-whiteboard--tool-rect"
      ) as any;
      document.body.appendChild(tool);
      await tool.updateComplete;

      const makeBoard = async () => {
        const board = document.createElement("simple-whiteboard") as any;
        const ready = new Promise((resolve) =>
          board.addEventListener("ready", resolve)
        );
        document.body.appendChild(board);
        await ready;
        return board;
      };
      const first = await makeBoard();
      const second = await makeBoard();

      tool.slot = "tools";
      first.appendChild(tool);
      const inFirst = first.getToolInstance("rect") === tool.getTool();
      second.appendChild(tool);
      const result = {
        inFirst,
        leftFirst: !first.getToolInstance("rect"),
        inSecond: second.getToolInstance("rect") === tool.getTool(),
        sameBoard: tool.getTool().getSimpleWhiteboardInstance() === second,
        imported: second.importItems([
          {
            id: "a",
            type: "rect",
            data: { x1: 0, y1: 0, x2: 9, y2: 9, options: {} },
          },
        ]),
      };
      first.remove();
      second.remove();
      tool.remove();
      return { ...result, items: second.getItems().length };
    });
    expect(result).toEqual({
      inFirst: true,
      leftFirst: true,
      inSecond: true,
      sameBoard: true,
      imported: undefined,
      items: 1,
    });
    expect(errors).toEqual([]);
  });

  test("Enter on the picture button opens the file chooser", async ({
    page,
  }) => {
    const button = toolButton(page, "Insert image");
    await button.focus();
    const [first] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.keyboard.press("Enter"),
    ]);
    expect(first).toBeTruthy();
    // Picked already, Space opens it again, as a second click does. Pressed
    // again if need be: Firefox opens no picker while the one before, which
    // Playwright took over, is still closing.
    await expect(async () => {
      const [second] = await Promise.all([
        page.waitForEvent("filechooser", { timeout: 2000 }),
        page.keyboard.press("Space"),
      ]);
      expect(second).toBeTruthy();
    }).toPass();
  });
});

test.describe("confirm()", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("is cancelled when the board leaves the page", async ({ page }) => {
    const result = await page.evaluate(async () => {
      const app = document.getElementById("app") as any;
      const parent = app.parentElement;
      const next = app.nextSibling;
      const asked = app.confirm({ title: "Sure?", message: "Really?" });
      await app.updateComplete;
      const labels = [
        ...app.shadowRoot.querySelectorAll("dialog.confirm button"),
      ].map((b: HTMLElement) => b.textContent!.trim());
      app.remove();
      const answer = await asked;
      // Asked while out of the page: no dialog, and no answer but "no".
      const detached = await app.confirm({ title: "Sure?", message: "Again?" });
      parent.insertBefore(app, next);
      await app.updateComplete;
      return {
        labels,
        answer,
        detached,
        dialogs: app.shadowRoot.querySelectorAll("dialog").length,
      };
    });
    expect(result).toEqual({
      labels: ["Cancel", "OK"],
      answer: false,
      detached: false,
      dialogs: 0,
    });

    // The board still takes keys: nothing is left blocking it.
    await drawShape(page, "rect", -60, -40, 60, 40);
    await page.evaluate(() =>
      (document.getElementById("app") as any).getCanvasElement().focus()
    );
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => itemCount(page)).toBe(0);
  });
});

test("a colour swatch's event stays inside the board", async ({ page }) => {
  await openApp(page);
  expect(
    await page.evaluate(() => customElements.get("color-select"))
  ).toBeUndefined();
  await page.evaluate(() => {
    (window as any).leaked = 0;
    document.addEventListener("color-click", () => (window as any).leaked++);
    (document.getElementById("app") as any).setCurrentTool("rect");
  });
  const red = page
    .locator("simple-whiteboard")
    .locator(
      '[role="radiogroup"][aria-label="Stroke"] simple-whiteboard-color-select[label="Red"]'
    );
  await red.click();
  await expect(red.getByRole("radio")).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => (window as any).leaked)).toBe(0);
});

test("fitToContent leaves a hidden board as it is", async ({ page }) => {
  await openApp(page);
  const zoom = await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    app.importItems([
      {
        id: "big",
        type: "rect",
        data: { x1: -2000, y1: -2000, x2: 2000, y2: 2000, options: {} },
      },
    ]);
    app.hidden = true;
    // Wait for the board to see its new size.
    await new Promise((resolve) => {
      const check = () =>
        app.getViewSize().width === 0
          ? resolve(null)
          : requestAnimationFrame(check);
      check();
    });
    const before = app.getCoordsContext().getZoom();
    app.fitToContent();
    return {
      items: app.getItems().length,
      before,
      after: app.getCoordsContext().getZoom(),
    };
  });
  expect(zoom).toEqual({ items: 1, before: 1, after: 1 });
});
