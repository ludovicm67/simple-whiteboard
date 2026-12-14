import AxeBuilder from "@axe-core/playwright";
import {
  test,
  openApp,
  worldToClient,
  expect,
  itemCount,
  setTool,
} from "./helpers";
import type { Page } from "@playwright/test";

const rect = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
  id,
  type: "rect",
  data: { x1, y1, x2, y2, options: { strokeWidth: 2 } },
});

/** Two rectangles side by side: a, then b on top. */
const ITEMS = [rect("a", -200, -50, -100, 50), rect("b", 0, -50, 100, 50)];

const TEXT = {
  id: "text",
  type: "text",
  data: {
    x: -50,
    y: 100,
    content: "Hello",
    options: { fontSize: 24, fontFamily: "sans-serif", color: "#000000" },
  },
};

const load = async (page: Page, items: object[] = ITEMS) => {
  await page.evaluate((items) => {
    const app = document.getElementById("app") as any;
    app.importItems(items);
    app.setCurrentTool("pointer");
  }, items);
};

const board = (page: Page) => page.locator("simple-whiteboard");
const menu = (page: Page) => board(page).locator(".context-menu");
const entry = (page: Page, name: string) =>
  menu(page).getByRole("menuitem", { name, exact: true });

const selectedIds = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getSelectedItemIds()
  );

const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (ids) => (document.getElementById("app") as any).setSelectedItemIds(ids),
    ids
  );

const order = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItems()
      .map((item: any) => item.getId())
  );

/** The data of every item, in stacking order. */
const allData = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any)
      .exportItems()
      .map((item: any) => item.data)
  );

const rightClick = async (page: Page, x: number, y: number) => {
  const p = await worldToClient(page, x, y);
  await page.mouse.click(p.x, p.y, { button: "right" });
};

const focusCanvas = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).shadowRoot
      .querySelector("canvas")
      .focus()
  );

/** The `data-action` of the focused menu entry, if any. */
const focusedAction = (page: Page) =>
  page.evaluate(
    () =>
      (document.getElementById("app") as any).shadowRoot.activeElement?.dataset
        ?.action ?? null
  );

test.beforeEach(async ({ page }) => {
  // These tests are about the page's own clipboard: without a readable system
  // clipboard, Paste only depends on what was copied here (see
  // clipboard.spec.ts for the system clipboard).
  await page.addInitScript(() => {
    delete (Clipboard.prototype as { read?: unknown }).read;
  });
  await openApp(page);
});

test("right-clicking an item selects it and opens its menu", async ({
  page,
}) => {
  await load(page);
  await rightClick(page, -200, 0);
  expect(await selectedIds(page)).toEqual(["a"]);
  await expect(menu(page)).toBeVisible();
  for (const name of ["Cut", "Copy", "Duplicate", "Bring to front", "Delete"]) {
    await expect(entry(page, name)).toBeVisible();
  }
  // Nothing was copied yet, and a is already at the back.
  await expect(entry(page, "Paste")).toBeDisabled();
  await expect(entry(page, "Send to back")).toBeDisabled();

  // Escape closes it and gives the focus back to the canvas.
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  expect(await selectedIds(page)).toEqual(["a"]);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (document.getElementById("app") as any).shadowRoot.activeElement
            ?.tagName
      )
    )
    .toBe("CANVAS");
});

test("clicking elsewhere closes the menu", async ({ page }) => {
  await load(page);
  await rightClick(page, -200, 0);
  await expect(menu(page)).toBeVisible();
  const p = await worldToClient(page, 0, 200);
  await page.mouse.click(p.x, p.y);
  await expect(menu(page)).toHaveCount(0);
});

test("on the empty board: paste and select all", async ({ page }) => {
  await load(page);
  await select(page, ["a"]);
  await rightClick(page, 0, 250);
  // The selection is cleared: the menu is about the board.
  expect(await selectedIds(page)).toEqual([]);
  await expect(entry(page, "Paste")).toBeDisabled();
  await expect(entry(page, "Delete")).toHaveCount(0);
  await entry(page, "Select all").click();
  expect(await selectedIds(page)).toEqual(["a", "b"]);
});

test("right-clicking inside a multiple selection keeps it", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a", "b"]);
  // Between the two items, inside the box around them.
  await rightClick(page, -50, 0);
  expect(await selectedIds(page)).toEqual(["a", "b"]);
  await entry(page, "Delete").click();
  expect(await itemCount(page)).toBe(0);

  // One undo brings both back.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await itemCount(page)).toBe(2);
});

test("duplicate puts a selected copy next to the item", async ({ page }) => {
  await load(page);
  await rightClick(page, 100, 0);
  await entry(page, "Duplicate").click();
  const ids = await order(page);
  expect(ids).toHaveLength(3);
  const copyId = ids[2];
  expect(copyId).not.toBe("b");
  expect(await selectedIds(page)).toEqual([copyId]);
  expect((await allData(page))[2]).toMatchObject({
    x1: 16,
    y1: -34,
    x2: 116,
    y2: 66,
  });

  // A single undo step.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(await order(page)).toEqual(["a", "b"]);
});

test("copy, then paste where the menu is opened", async ({ page }) => {
  await load(page);
  await rightClick(page, -100, 0);
  await entry(page, "Copy").click();
  await rightClick(page, 200, 200);
  await entry(page, "Paste").click();
  const data = await allData(page);
  expect(data).toHaveLength(3);
  // Centred on where the menu was opened (give or take the pixel the mouse
  // was rounded to).
  const { x1, y1, x2, y2 } = data[2];
  expect(x2 - x1).toBe(100);
  expect(Math.abs((x1 + x2) / 2 - 200)).toBeLessThanOrEqual(1);
  expect(Math.abs((y1 + y2) / 2 - 200)).toBeLessThanOrEqual(1);
});

test("keyboard: copy and paste a little further each time", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a"]);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");
  await page.keyboard.press("ControlOrMeta+v");
  const data = await allData(page);
  expect(data.map((d: any) => d.x1)).toEqual([-200, 0, -184, -168]);
  await expect(board(page).locator('[role="status"]')).toHaveText(/Pasted/);
});

test("keyboard: cut, then paste puts it back in place", async ({ page }) => {
  await load(page);
  await select(page, ["a", "b"]);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+x");
  expect(await itemCount(page)).toBe(0);
  await page.keyboard.press("ControlOrMeta+v");
  const data = await allData(page);
  expect(data.map((d: any) => d.x1)).toEqual([-200, 0]);
  expect(await selectedIds(page)).toHaveLength(2);
});

test("clipboard shortcuts do nothing behind the menu or the dialog", async ({
  page,
}) => {
  await load(page);
  await select(page, ["a"]);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+c");

  // The context menu is open: the cut would act on the board behind it.
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+x");
  expect(await order(page)).toEqual(["a", "b"]);
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");

  // The clear confirmation is open: nothing is pasted behind it.
  await page.evaluate(() =>
    (document.getElementById("app") as any).setCurrentTool("clear")
  );
  const dialog = board(page).locator("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("ControlOrMeta+v");
  expect(await itemCount(page)).toBe(2);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await itemCount(page)).toBe(2);
});

test("keyboard: duplicate and arrange the selection", async ({ page }) => {
  await load(page, [...ITEMS, rect("c", 200, -50, 300, 50)]);
  await select(page, ["a"]);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+]");
  expect(await order(page)).toEqual(["b", "a", "c"]);
  await page.keyboard.press("ControlOrMeta+Shift+]");
  expect(await order(page)).toEqual(["b", "c", "a"]);
  await page.keyboard.press("ControlOrMeta+Shift+[");
  expect(await order(page)).toEqual(["a", "b", "c"]);

  await page.keyboard.press("ControlOrMeta+d");
  expect(await itemCount(page)).toBe(4);
});

test("copied items can be pasted into another board", async ({ page }) => {
  await load(page);
  await select(page, ["b"]);
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.copySelection();
    const other = document.createElement("simple-whiteboard") as any;
    other.id = "other";
    other.style.cssText = "display: block; width: 300px; height: 200px";
    other.innerHTML = `<simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>`;
    document.body.appendChild(other);
  });
  await page.waitForFunction(
    () =>
      (document.getElementById("other") as any)?.getToolInstance?.("rect") !==
      undefined
  );
  const pasted = await page.evaluate(() => {
    const other = document.getElementById("other") as any;
    other.paste();
    return other.exportItems().map((item: any) => item.type);
  });
  expect(pasted).toEqual(["rect"]);
});

test("from the keyboard: Shift+F10 opens it, arrows move, Enter runs", async ({
  page,
}) => {
  await load(page);
  await select(page, ["b"]);
  await focusCanvas(page);
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await expect.poll(() => focusedAction(page)).toBe("cut");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusedAction(page)).toBe("copy");
  // Paste is disabled: it is skipped.
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusedAction(page)).toBe("duplicate");
  await page.keyboard.press("End");
  await expect.poll(() => focusedAction(page)).toBe("delete");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusedAction(page)).toBe("cut");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  expect(await order(page)).toEqual(["a"]);
  await expect(menu(page)).toHaveCount(0);
});

/** What the board last announced to assistive technology. */
const status = async (page: Page) =>
  (await board(page).locator('[role="status"]').textContent())?.trim();

test("menu actions are announced like their shortcuts", async ({ page }) => {
  await load(page);
  await rightClick(page, 0, 250);
  await entry(page, "Select all").click();
  await expect.poll(() => status(page)).toBe("2 items selected");
  await rightClick(page, 50, 0);
  await entry(page, "Duplicate").click();
  await expect.poll(() => status(page)).toBe("Duplicated");
  await rightClick(page, 66, 16);
  await entry(page, "Delete").click();
  await expect.poll(() => status(page)).toBe("2 items deleted");
  expect(await itemCount(page)).toBe(2);
});

test("copy and cut are announced once without the copy command", async ({
  page,
}) => {
  await load(page);
  // Without `execCommand`, the menu copies to the page's clipboard alone.
  await page.evaluate(() => {
    (document as any).execCommand = undefined;
  });
  await rightClick(page, -150, 0);
  await entry(page, "Copy").click();
  // Announced twice, the text would gain an invisible character.
  await expect.poll(() => status(page)).toBe("Copied");
  expect(
    await board(page).locator('[role="status"]').textContent()
  ).not.toContain("\u200b");
  await rightClick(page, -150, 0);
  await entry(page, "Cut").click();
  await expect.poll(() => status(page)).toBe("Cut");
  expect(await order(page)).toEqual(["b"]);
});

test("keys pressed in the menu do not reach the board", async ({ page }) => {
  await load(page);
  await select(page, ["b"]);
  await focusCanvas(page);
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  // Not Backspace: WebKit goes back in history on one nothing prevents.
  for (const key of ["Delete", "Control+d", "Meta+d"]) {
    await page.keyboard.press(key);
  }
  expect(await order(page)).toEqual(["a", "b"]);
  await expect(menu(page)).toBeVisible();
});

test("edit text, from the menu or with a double-click", async ({ page }) => {
  await load(page, [TEXT, rect("a", -300, -50, -200, 50)]);
  const editor = board(page).locator("textarea");

  await rightClick(page, -300, 0);
  await expect(entry(page, "Edit text")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await rightClick(page, -40, 110);
  await entry(page, "Edit text").click();
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();

  // Deselect, then double-click the text.
  const empty = await worldToClient(page, 200, 250);
  await page.mouse.click(empty.x, empty.y);
  await expect(editor).toBeHidden();
  const p = await worldToClient(page, -40, 110);
  await page.mouse.dblclick(p.x, p.y);
  await expect(editor).toBeVisible();
});

test("the right button never draws", async ({ page }) => {
  await load(page);
  await setTool(page, "pen");
  const a = await worldToClient(page, -50, 150);
  const b = await worldToClient(page, 50, 200);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up({ button: "right" });
  expect(await itemCount(page)).toBe(2);
});

test("right-clicking an item with another tool switches to selection", async ({
  page,
}) => {
  await load(page);
  await setTool(page, "pen");
  await rightClick(page, 100, 0);
  expect(await selectedIds(page)).toEqual(["b"]);
  expect(
    await page.evaluate(() =>
      (document.getElementById("app") as any).getCurrentTool()
    )
  ).toBe("pointer");
});

test("the menu stays inside the board", async ({ page }) => {
  await load(page);
  const box = (await board(page).boundingBox())!;
  await page.mouse.click(box.x + box.width - 5, box.y + box.height - 5, {
    button: "right",
  });
  const m = (await menu(page).boundingBox())!;
  expect(m.x + m.width).toBeLessThanOrEqual(box.x + box.width);
  expect(m.y + m.height).toBeLessThanOrEqual(box.y + box.height);
});

for (const theme of ["light", "dark"] as const) {
  test(`the open menu has no accessibility violations (${theme})`, async ({
    page,
  }) => {
    await load(page);
    await page.evaluate(async (t) => {
      const app = document.getElementById("app") as any;
      app.theme = t;
      await app.updateComplete;
    }, theme);
    await rightClick(page, -200, 0);
    await expect(menu(page)).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map((v) => `${v.id}: ${v.help}`)
    ).toEqual([]);
  });
}

test.describe("on a short board", () => {
  test("the menu stays inside the board and scrolls", async ({ page }) => {
    await load(page);
    await page.evaluate(() => {
      (document.getElementById("app") as HTMLElement).style.height = "220px";
    });
    // Wait for the board to have followed its new size.
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.getElementById("app") as any).getViewSize().height
        )
      )
      .toBe(220);
    await select(page, ["b"]);
    const b = await worldToClient(page, 50, 0);
    await page.mouse.click(b.x, b.y, { button: "right" });
    await expect(menu(page)).toBeVisible();
    const fits = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const m = app.shadowRoot.querySelector(".context-menu") as HTMLElement;
      // Layout offsets: the pop-in animation scales the painted box.
      const room = (m.offsetParent as HTMLElement).clientHeight;
      return {
        inside: m.offsetTop >= 0 && m.offsetTop + m.offsetHeight <= room,
        scrolls: m.scrollHeight > m.clientHeight,
      };
    });
    expect(fits).toEqual({ inside: true, scrolls: true });
  });

  test("opened from the keyboard with nothing to do, the menu takes the focus and Escape closes it", async ({
    page,
  }) => {
    await focusCanvas(page);
    await page.keyboard.press("Shift+F10");
    await expect(menu(page)).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const active = (document.getElementById("app") as any).shadowRoot
            .activeElement;
          return (
            active?.classList.contains("context-menu") ||
            !!active?.closest(".context-menu")
          );
        })
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.getElementById("app") as any).shadowRoot.activeElement
              ?.tagName
        )
      )
      .toBe("CANVAS");
  });
});
