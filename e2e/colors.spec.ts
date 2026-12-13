import { test } from "@playwright/test";
import { openApp, drawShape, setTool, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** The data of the only item on the board. */
const itemData = (page: Page) =>
  page.evaluate(
    () => (document.getElementById("app") as any).exportItems()[0].data
  );

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("each palette fills its row with six presets and a custom picker", async ({
  page,
}) => {
  const panel = page.locator("simple-whiteboard .tools-options");
  for (const tool of ["rect", "pen", "sticky"]) {
    await setTool(page, tool);
    const rows = panel.locator(".color-row");
    for (const row of await rows.all()) {
      await expect(row.getByRole("radio")).toHaveCount(6);
      await expect(row.locator('input[type="color"]')).toHaveCount(1);
      // Everything sits on one line.
      const tops = await row
        .locator('color-select, input[type="color"]')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
      expect(new Set(tops).size).toBe(1);
    }
  }
});

test("the custom picker sets any colour, and shows it while in use", async ({
  page,
}) => {
  const panel = page.locator("simple-whiteboard .tools-options");
  const stroke = panel.getByRole("radiogroup", { name: "Stroke" });
  const custom = panel.getByLabel("Stroke: Custom color");

  await setTool(page, "rect");
  await drawShape(page, "rect", -100, -60, 60, 40);

  // A preset in use: the picker is not marked.
  await expect(custom).not.toHaveClass(/color-custom--active/);

  // Picking a custom colour applies it to the selected shape, and no preset
  // stays checked.
  await custom.fill("#e91e63");
  expect((await itemData(page)).options.stroke).toBe("#e91e63");
  await expect(custom).toHaveClass(/color-custom--active/);
  await expect(custom).toHaveValue("#e91e63");
  await expect(stroke.locator('[aria-checked="true"]')).toHaveCount(0);

  // The next shape starts with it too.
  await drawShape(page, "rect", 80, -60, 200, 40);
  const next = await page.evaluate(
    () => (document.getElementById("app") as any).exportItems()[1].data.options
  );
  expect(next.stroke).toBe("#e91e63");

  // Back to a preset: the picker is no longer marked.
  await stroke.getByRole("radio", { name: "Violet" }).click();
  await expect(custom).not.toHaveClass(/color-custom--active/);
});

test("the custom picker works for sticky notes", async ({ page }) => {
  const panel = page.locator("simple-whiteboard .tools-options");
  await setTool(page, "sticky");
  await panel.getByLabel("Color: Custom color").fill("#c0ffee");
  await drawShape(page, "sticky", -100, -60, 60, 40);
  expect((await itemData(page)).backgroundColor).toBe("#c0ffee");
});

test("a colour that is not hex never reaches the picker's style", async ({
  page,
}) => {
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
          y2: 100,
          options: { stroke: "red; background: url(https://example.com/x)" },
        },
      },
    ]);
    app.setCurrentTool("pointer");
    app.setSelectedItemId("r");
  });
  const custom = page
    .locator("simple-whiteboard .tools-options")
    .getByLabel("Stroke: Custom color");
  await expect(custom).toBeVisible();
  await expect(custom).not.toHaveClass(/color-custom--active/);
  expect(await custom.getAttribute("style")).not.toContain("url");
});

test("the chosen swatch carries a check mark that shows on its colour", async ({
  page,
}) => {
  await setTool(page, "rect");
  const marks = await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    return [...app.shadowRoot.querySelectorAll("color-select")].map(
      (swatch: any) => {
        const button = swatch.shadowRoot.querySelector("button");
        return {
          checked: button.getAttribute("aria-checked") === "true",
          mark: getComputedStyle(button, "::after").content !== "none",
          color: swatch.color,
          ink: getComputedStyle(swatch)
            .getPropertyValue("--check-color")
            .trim(),
        };
      }
    );
  });
  // One chosen colour per row, and only those are marked.
  expect(marks.filter((m) => m.checked).length).toBeGreaterThan(0);
  for (const m of marks) {
    expect(m.mark, m.color).toBe(m.checked);
  }
  // White on a dark colour, black on a light one, the text colour on none.
  const ink = (color: string) => marks.find((m) => m.color === color)?.ink;
  expect(ink("#000000")).toBe("#fff");
  expect(ink("#135aa0")).toBe("#fff");
  expect(ink("#9bff8c")).toBe("#000");
  expect(ink("transparent")).not.toMatch(/^#(000|fff)$/);
});
