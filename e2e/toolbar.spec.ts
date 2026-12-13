import { test } from "@playwright/test";
import { openApp, expect } from "./helpers";

test("the toolbar separates groups of related tools", async ({ page }) => {
  await openApp(page);
  const toolbar = page.locator("simple-whiteboard .tools");
  // Navigate | shapes | content | erase: three dividers, hidden from
  // assistive technology, and the twelve tools are still the only buttons.
  await expect(toolbar.locator(".tools-separator")).toHaveCount(3);
  await expect(toolbar.locator(".tools-separator").first()).toHaveAttribute(
    "aria-hidden",
    "true"
  );
  await expect(toolbar.getByRole("button")).toHaveCount(12);
});

test("a toolbar that does not fit fades at its edge until scrolled", async ({
  page,
}) => {
  await openApp(page);
  const toolbar = page.locator("simple-whiteboard .tools");
  await expect(toolbar).not.toHaveClass(/tools--more/);

  // A narrow board, as in a sidebar: some tools are out of view.
  await page.evaluate(() => {
    document.querySelector("main")!.style.width = "360px";
  });
  await expect(toolbar).toHaveClass(/tools--more/);

  // Scrolled to the end, nothing more to show.
  await toolbar.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  await expect(toolbar).not.toHaveClass(/tools--more/);

  // And it never covers the menu button.
  const [menu, tools] = await Promise.all([
    page.locator("simple-whiteboard-menu .btn-container").boundingBox(),
    toolbar.boundingBox(),
  ]);
  expect(tools!.x).toBeGreaterThanOrEqual(menu!.x + menu!.width);
});

test("the tooltip sits under its button on a board away from the page's left edge", async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() => {
    const app = document.getElementById("app") as HTMLElement;
    app.style.marginLeft = "150px";
    app.style.width = "700px";
  });
  const board = page.locator("simple-whiteboard");
  const button = board.locator(".tools button").nth(3);
  await button.hover();
  const tooltip = board.locator("#tools-tooltip");
  await expect(tooltip).toBeVisible();
  const b = (await button.boundingBox())!;
  const t = (await tooltip.boundingBox())!;
  expect(Math.abs(t.x + t.width / 2 - (b.x + b.width / 2))).toBeLessThan(2);
});

test("the tooltip stays while the pointer moves onto it, and goes after", async ({
  page,
}) => {
  await openApp(page);
  const board = page.locator("simple-whiteboard");
  const button = board.locator(".tools button").nth(3);
  await button.hover();
  const tooltip = board.locator("#tools-tooltip");
  await expect(tooltip).toBeVisible();
  const t = (await tooltip.boundingBox())!;
  // Across the gap and onto the tooltip, in a few steps.
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 4 });
  await page.waitForTimeout(500);
  await expect(tooltip).toBeVisible();
  await page.mouse.move(t.x + t.width / 2, t.y + 200);
  await expect(tooltip).toBeHidden();
});

test("a mouse wheel over a toolbar that does not fit scrolls it sideways", async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() => {
    document.querySelector("main")!.style.width = "360px";
  });
  const toolbar = page.locator("simple-whiteboard .tools");
  await expect(toolbar).toHaveClass(/tools--more/);
  const box = (await toolbar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 120);
  await expect
    .poll(() => toolbar.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  // The board itself did not pan.
  expect(
    await page.evaluate(() =>
      (document.getElementById("app") as any).getCoordsContext().getCoords()
    )
  ).toEqual({ x: 0, y: 0 });
});
