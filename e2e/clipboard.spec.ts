import { test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { openApp, worldToClient, expect } from "./helpers";

const rect = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
  id,
  type: "rect",
  data: { x1, y1, x2, y2, options: { strokeWidth: 2 } },
});

/** A tab of its own: nothing is shared with the others but the clipboard. */
const openTab = async (browser: Browser): Promise<Page> => {
  const page = await (await browser.newContext()).newPage();
  await openApp(page);
  return page;
};

const load = (page: Page, items: object[]) =>
  page.evaluate((items) => {
    const app = document.getElementById("app") as any;
    app.importItems(items);
  }, items);

const select = (page: Page, ids: string[]) =>
  page.evaluate((ids) => {
    const app = document.getElementById("app") as any;
    app.setSelectedItemIds(ids);
  }, ids);

const focusCanvas = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).shadowRoot
      .querySelector("canvas")
      .focus()
  );

const items = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any)
      .getItems()
      .map((item: any) => item.export())
  );

const selectedIds = (page: Page) =>
  page.evaluate(() =>
    (document.getElementById("app") as any).getSelectedItemIds()
  );

const status = (page: Page) =>
  page.evaluate(
    () =>
      (document.getElementById("app") as any).shadowRoot.querySelector(
        '[role="status"]'
      ).textContent
  );

/** The middle of the visible part of the board, in world coordinates. */
const viewCenter = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const size = app.getViewSize();
    const view = app
      .getCoordsContext()
      .getVisibleWorldRect(size.width, size.height);
    return { x: view.x + view.width / 2, y: view.y + view.height / 2 };
  });

/**
 * Put a picture in the system clipboard, as copying one in another app does.
 * Browsers only allow it during a user action: a button of the page does it
 * when clicked.
 */
const copyPicture = async (page: Page) => {
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "copy-picture";
    button.textContent = "Copy a picture";
    button.style.cssText = "position: fixed; top: 0; left: 0; z-index: 9";
    button.onclick = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 20;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ff0000";
      ctx.fillRect(0, 0, 40, 20);
      const blob = new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b!), "image/png")
      );
      navigator.clipboard
        .write([new ClipboardItem({ "image/png": blob })])
        .then(() => (button.dataset.done = "true"));
    };
    document.body.append(button);
  });
  await page.click("#copy-picture");
  await expect(page.locator("#copy-picture")).toHaveAttribute(
    "data-done",
    "true"
  );
};

test("items copied in one tab are pasted in another", async ({ browser }) => {
  const from = await openTab(browser);
  await load(from, [rect("a", -200, -50, -100, 50)]);
  await select(from, ["a"]);
  await focusCanvas(from);
  await from.keyboard.press("ControlOrMeta+c");
  await expect.poll(() => status(from)).toMatch(/Copied/);

  const to = await openTab(browser);
  await focusCanvas(to);
  await to.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(to)).toHaveLength(1);
  const [pasted] = await items(to);
  expect(pasted.type).toBe("rect");
  expect(pasted.id).not.toBe("a");
  // The same size, a little away from where it was copied.
  expect(pasted.data.x2 - pasted.data.x1).toBe(100);
  expect(pasted.data.x1).toBeGreaterThan(-200);
  expect(await selectedIds(to)).toEqual([pasted.id]);
  expect(await status(to)).toMatch(/Pasted/);

  // Pasting the same copy again shifts it further.
  await to.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(to)).toHaveLength(2);
  const [, again] = await items(to);
  expect(again.data.x1).toBeGreaterThan(pasted.data.x1);
});

test("items cut in one tab move to another", async ({ browser }) => {
  const from = await openTab(browser);
  await load(from, [
    rect("a", -200, -50, -100, 50),
    rect("b", 0, -50, 100, 50),
  ]);
  await select(from, ["a", "b"]);
  await focusCanvas(from);
  await from.keyboard.press("ControlOrMeta+x");
  await expect.poll(() => items(from)).toHaveLength(0);

  const to = await openTab(browser);
  await focusCanvas(to);
  await to.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(to)).toHaveLength(2);
  // Cut items come back where they were.
  expect((await items(to)).map((item: any) => item.data.x1)).toEqual([-200, 0]);
});

test("a pasted picture is added, centred and selected", async ({
  page,
  browserName,
}) => {
  if (browserName === "chromium") {
    await page.context().grantPermissions(["clipboard-write"]);
  }
  await openApp(page);
  await copyPicture(page);
  await focusCanvas(page);
  // In the middle of the part of the view the panels leave clear.
  const center = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const area = app.getClearViewRect();
    return app
      .getCoordsContext()
      .convertFromCanvas((area.left + area.right) / 2, (area.top + area.bottom) / 2);
  });
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(page)).toHaveLength(1);
  const [picture] = await items(page);
  expect(picture.type).toBe("picture");
  expect(picture.data.src).toMatch(/^data:image\/png;base64,/);
  const { x1, y1, x2, y2 } = picture.data;
  expect(Math.abs((x1 + x2) / 2 - center.x)).toBeLessThan(1);
  expect(Math.abs((y1 + y2) / 2 - center.y)).toBeLessThan(1);
  await expect.poll(() => selectedIds(page)).toEqual([picture.id]);
});

test("pasted text becomes a text item, and fields keep their own copy and paste", async ({
  page,
}) => {
  await openApp(page);
  // A field outside the board copies as usual.
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "field";
    field.value = "Hello\nboard";
    document.body.append(field);
  });
  await page.locator("#field").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");

  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(page)).toHaveLength(1);
  const [text] = await items(page);
  expect(text.type).toBe("text");
  expect(text.data.content).toBe("Hello\nboard");
  expect(await selectedIds(page)).toEqual([text.id]);

  // While the text is edited, pasting goes into it.
  await page.evaluate((id) => {
    const app = document.getElementById("app") as any;
    app.editItem(id);
  }, text.id);
  const editor = page.locator("simple-whiteboard textarea");
  await expect(editor).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(editor).toHaveValue("Hello\nboardHello\nboard");
  expect(await items(page)).toHaveLength(1);
});

test("pasting what is out of sight puts it in the middle of the view", async ({
  page,
}) => {
  await openApp(page);
  await load(page, [rect("a", -50, -50, 50, 50)]);
  await select(page, ["a"]);
  await focusCanvas(page);
  await page.keyboard.press("ControlOrMeta+c");
  await expect.poll(() => status(page)).toMatch(/Copied/);
  // Far away from the copied item.
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.getCoordsContext().setOffset(5000, 5000);
    app.draw();
  });
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(page)).toHaveLength(2);
  const [, pasted] = await items(page);
  const center = await viewCenter(page);
  const { x1, y1, x2, y2 } = pasted.data;
  expect(Math.abs((x1 + x2) / 2 - center.x)).toBeLessThan(1);
  expect(Math.abs((y1 + y2) / 2 - center.y)).toBeLessThan(1);
});

test("the context menu pastes from the system clipboard", async ({
  browser,
  browserName,
}) => {
  // Only Chromium lets a test grant the permission to read the clipboard.
  test.skip(browserName !== "chromium", "needs the clipboard-read permission");
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const from = await context.newPage();
  await openApp(from);
  await load(from, [rect("a", -200, -50, -100, 50)]);
  const a = await worldToClient(from, -150, 0);
  await from.mouse.click(a.x, a.y, { button: "right" });
  await from
    .locator("simple-whiteboard .context-menu")
    .getByRole("menuitem", { name: "Copy", exact: true })
    .click();

  // Another board, which shares nothing with the first but the clipboard.
  const to = await (
    await browser.newContext({
      permissions: ["clipboard-read", "clipboard-write"],
    })
  ).newPage();
  await openApp(to);
  const at = await worldToClient(to, 200, 200);
  await to.mouse.click(at.x, at.y, { button: "right" });
  const paste = to
    .locator("simple-whiteboard .context-menu")
    .getByRole("menuitem", { name: "Paste", exact: true });
  await expect(paste).toBeEnabled();
  await paste.click();
  await expect.poll(() => items(to)).toHaveLength(1);
  const [pasted] = await items(to);
  // Centred on where the menu was opened.
  const { x1, y1, x2, y2 } = pasted.data;
  expect(Math.abs((x1 + x2) / 2 - 200)).toBeLessThanOrEqual(1);
  expect(Math.abs((y1 + y2) / 2 - 200)).toBeLessThanOrEqual(1);
});

test("the context menu's Copy reaches another tab, even over plain HTTP", async ({
  browser,
}) => {
  // As on a page served over plain HTTP: no `navigator.clipboard` at all.
  const from = await (await browser.newContext()).newPage();
  await from.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "clipboard", {
      get: () => undefined,
    });
  });
  await openApp(from);
  expect(await from.evaluate(() => navigator.clipboard)).toBeUndefined();
  await load(from, [rect("a", -200, -50, -100, 50)]);
  const a = await worldToClient(from, -150, 0);
  await from.mouse.click(a.x, a.y, { button: "right" });
  await from
    .locator("simple-whiteboard .context-menu")
    .getByRole("menuitem", { name: "Copy", exact: true })
    .click();
  await expect.poll(() => status(from)).toMatch(/Copied/);

  const to = await openTab(browser);
  await focusCanvas(to);
  await to.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(to)).toHaveLength(1);
  expect((await items(to))[0].type).toBe("rect");
});

test("a picture decoded in the middle of a drag waits for it to end", async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() =>
    (document.getElementById("app") as any).setCurrentTool("pen")
  );
  const start = await worldToClient(page, -100, 0);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y + 20);

  // A picture arrives while the stroke is being drawn.
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 10;
    canvas.height = 10;
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), "image/png")
    );
    const app = document.getElementById("app") as any;
    void app
      .getToolInstance("picture")
      .insertPicture(new File([blob], "late.png", { type: "image/png" }));
  });
  await page.waitForTimeout(300);
  expect((await items(page)).map((item: any) => item.type)).toEqual(["pen"]);
  expect(
    await page.evaluate(() =>
      (document.getElementById("app") as any).getCurrentTool()
    )
  ).toBe("pen");

  await page.mouse.move(start.x + 80, start.y + 40);
  await page.mouse.up();
  await expect
    .poll(async () => (await items(page)).map((item: any) => item.type))
    .toEqual(["pen", "picture"]);
  // The stroke and the picture are two undo steps.
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect((await items(page)).map((item: any) => item.type)).toEqual(["pen"]);
});
