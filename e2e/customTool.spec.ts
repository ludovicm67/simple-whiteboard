import type { Page } from "@playwright/test";
import { test, openApp, expect } from "./helpers";

/**
 * Register the custom tool exactly as the API page shows it ("Custom tools"),
 * on the demo board. Its imports are handed in: the board's own module, and
 * Lit's `html`, from a module the dev server resolves `lit` in as it does for
 * the board (`fixtures/lit.ts`), so both share the same Lit.
 */
const addDotTool = async (page: Page) => {
  await page.goto("/api.html");
  const code = await page.locator("#code-custom-tool").textContent();
  expect(code).toContain("customElements.define");
  await openApp(page);
  await page.evaluate(async (source) => {
    // Paths the dev server serves to the page, not modules of the tests.
    const [libPath, litPath] = ["/src/index.ts", "/e2e/fixtures/lit.ts"];
    const lib = await import(/* @vite-ignore */ libPath);
    const { html } = await import(/* @vite-ignore */ litPath);
    const body = source!.replace(/^import .*$/gm, "");
    new Function("ElementLib", "ItemLib", "ToolLib", "html", body)(
      lib.ElementLib,
      lib.ItemLib,
      lib.ToolLib,
      html
    );
    const app = document.getElementById("app") as any;
    const tool = document.createElement("my-dot-tool");
    tool.slot = "tools";
    app.appendChild(tool);
    await (tool as any).updateComplete;
    await app.updateComplete;
  }, code);
};

test("the custom tool from the docs draws, moves, exports and validates", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await addDotTool(page);
  const board = page.locator("simple-whiteboard");
  const button = board
    .getByRole("toolbar")
    .getByRole("button", { name: "Dot", exact: true });
  await expect(button).toBeVisible();

  // With the pointer.
  await button.click();
  const box = (await board.locator("canvas").boundingBox())!;
  await page.mouse.click(box.x + 300, box.y + 300);
  const exported = () =>
    page.evaluate(() =>
      (document.getElementById("app") as any)
        .exportItems()
        .filter((item: any) => item.type === "dot")
    );
  expect(await exported()).toHaveLength(1);

  // From the keyboard: Enter again on the chosen tool, announced by name.
  await button.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => board.locator('[role="status"]').textContent())
    .toContain("Dot added");
  expect(await exported()).toHaveLength(2);

  // It moves with the arrow keys, and undoes.
  const before = (await exported())[1].data.x;
  await page.keyboard.press("Shift+ArrowRight");
  expect((await exported())[1].data.x).toBeGreaterThan(before);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await exported())[1].data.x).toBeCloseTo(before);

  // Items from elsewhere are checked by its validateData().
  const imported = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.importItems([
      { id: "ok", type: "dot", data: { x: 1, y: 2, color: "#000000" } },
      { id: "bad", type: "dot", data: { x: "1", y: 2, color: "#000000" } },
    ]);
    return app.getItems().map((item: any) => item.getId());
  });
  expect(imported).toEqual(["ok"]);

  // Copy and paste work through its import.
  await page.evaluate(() =>
    (document.getElementById("app") as any).setSelectedItemId("ok")
  );
  await board.locator("canvas").focus();
  await page.keyboard.press("ControlOrMeta+d");
  expect(await exported()).toHaveLength(2);

  // Its name can be translated, as the docs show.
  await page.evaluate(async () => {
    const app = document.getElementById("app") as any;
    app
      .getI18nContext()
      .getInstance()
      .addResource("en", "translation", "tool-tooltip-dot", "Red dot");
    app.requestUpdate();
    await app.updateComplete;
  });
  await expect(
    board.getByRole("toolbar").getByRole("button", { name: "Red dot" })
  ).toBeVisible();
  expect(errors).toEqual([]);
});
