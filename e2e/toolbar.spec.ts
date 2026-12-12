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
