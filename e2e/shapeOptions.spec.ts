import { test } from "@playwright/test";
import { openApp, drawShape, setTool, itemCount, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** The options of the only item on the board. */
const itemOptions = (page: Page) =>
  page.evaluate(
    () => (document.getElementById("app") as any).exportItems()[0].data.options
  );

/** Set a range input's value as a user would, firing `input`. */
const slide = (page: Page, value: number) =>
  page
    .locator("simple-whiteboard .tools-options")
    .getByRole("slider", { name: "Stroke width" })
    .evaluate((input: HTMLInputElement, v) => {
      input.value = String(v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

for (const { tool, fill } of [
  { tool: "rect", fill: true },
  { tool: "circle", fill: true },
  { tool: "line", fill: false },
  { tool: "arrow", fill: false },
]) {
  test(`the ${tool} options edit the selected shape and the next ones`, async ({
    page,
  }) => {
    const panel = page.locator("simple-whiteboard .tools-options");
    const stroke = panel.getByRole("radiogroup", { name: "Stroke" });
    const fillGroup = panel.getByRole("radiogroup", { name: "Fill" });

    // Nothing selected: the options for the next shape, without Delete.
    await setTool(page, tool);
    await expect(panel.getByRole("slider", { name: "Stroke width" })).toBeVisible();
    await expect(stroke.getByRole("radio")).toHaveCount(6);
    await expect(fillGroup).toHaveCount(fill ? 1 : 0);
    await expect(panel.getByRole("button", { name: "Delete" })).toHaveCount(0);

    // Draw one: it ends up selected, and the panel now edits it.
    await drawShape(page, tool, -100, -60, 60, 40);
    await stroke.getByRole("radio").nth(1).click();
    await slide(page, 22);
    if (fill) {
      await fillGroup.getByRole("radio").nth(2).click();
    }
    const options = await itemOptions(page);
    expect(options.stroke).toBe("#ff1a40");
    expect(options.strokeWidth).toBe(22);
    if (fill) {
      expect(options.fill).toBe("#9bff8c");
    }
    await expect(stroke.getByRole("radio").nth(1)).toHaveAttribute(
      "aria-checked",
      "true"
    );

    // The next shape starts with the same choices.
    await drawShape(page, tool, 80, -60, 200, 40);
    const next = await page.evaluate(
      () => (document.getElementById("app") as any).exportItems()[1].data.options
    );
    expect(next).toMatchObject({ stroke: "#ff1a40", strokeWidth: 22 });

    // Delete removes the selected shape.
    await panel.getByRole("button", { name: "Delete" }).click();
    expect(await itemCount(page)).toBe(1);
  });
}
