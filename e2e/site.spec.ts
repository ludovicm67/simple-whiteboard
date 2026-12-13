import { test } from "@playwright/test";
import { trackErrors, expect } from "./helpers";

test.describe("landing page (index.html)", () => {
  test("loads without errors and shows the hero", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/index.html");

    await expect(page).toHaveTitle(/Simple Whiteboard/);
    await expect(page.locator("h1")).toContainText("whiteboard");
    await expect(page.locator(".stat-num").first()).toBeVisible();
    // The 12 feature cards, and the 6 accessibility ones.
    await expect(page.locator("#features .feature")).toHaveCount(12);
    await expect(page.locator("#accessibility .feature")).toHaveCount(6);
    expect(errors).toEqual([]);
  });

  test("embeds the real, interactive whiteboard in the hero", async ({ page }) => {
    await page.goto("/index.html");
    await page.waitForFunction(() => {
      const b = document.getElementById("hero-board") as any;
      return b?.shadowRoot?.querySelectorAll(".tools button").length === 8;
    });

    // The gate keeps the page scrollable until clicked; clicking it reveals the
    // interactive board.
    const gate = page.locator(".board-gate");
    await expect(gate).toBeVisible();
    await expect(gate).not.toHaveClass(/\bhidden\b/);
    await gate.click();
    // The gate fades out (opacity + pointer-events) via the `hidden` class.
    await expect(gate).toHaveClass(/\bhidden\b/);

    // "Click to doodle" hands over a pen, so the next stroke just works.
    await expect
      .poll(() =>
        page.evaluate(() =>
          (document.getElementById("hero-board") as any).getCurrentTool()
        )
      )
      .toBe("pen");

    const board = (await page.locator("#hero-board").boundingBox())!;
    await page.mouse.move(board.x + 200, board.y + 200);
    await page.mouse.down();
    await page.mouse.move(board.x + 300, board.y + 260, { steps: 6 });
    await page.mouse.up();
    expect(
      await page.evaluate(() =>
        (document.getElementById("hero-board") as any)
          .getItems()
          .map((item: any) => item.getType())
      )
    ).toEqual(["pen"]);
  });

  test("the primary CTAs point to the app and the docs", async ({ page }) => {
    await page.goto("/index.html");
    await expect(
      page.getByRole("link", { name: /Try the whiteboard/i })
    ).toHaveAttribute("href", "/app.html");
    await expect(page.getByRole("link", { name: "Read the docs" })).toHaveAttribute(
      "href",
      "/api.html"
    );
  });

  test("does not overflow horizontally at any width", async ({ page }) => {
    await page.goto("/index.html");
    for (const width of [360, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(120);
      const overflows = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1
      );
      expect(overflows, `overflow at ${width}px`).toBe(false);
    }
  });

  test("the hero board shows no button chrome behind its gate", async ({
    page,
  }) => {
    await page.goto("/index.html");
    // The gate is a button so it can be activated with the keyboard; none of
    // the browser's button styling may show on top of the board.
    const chrome = await page
      .locator(".board-gate")
      .evaluate((el) => {
        const style = getComputedStyle(el as HTMLElement);
        return {
          borderWidth: style.borderTopWidth,
          borderStyle: style.borderTopStyle,
          padding: style.paddingTop,
        };
      });
    expect(chrome).toEqual({
      borderWidth: "0px",
      borderStyle: "none",
      padding: "0px",
    });
  });

  test("the nav fits even with a wider fallback font", async ({ page }) => {
    // Inter is not installed everywhere (CI included), so the nav has to hold
    // up with whatever it falls back to. Verdana is wider than any of those
    // fallbacks: the brand truncates rather than pushing the page sideways.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/index.html");
    await page.addStyleTag({
      content:
        "body, .brand, .btn, .nav-links a { font-family: Verdana, sans-serif !important; }",
    });

    const overflows = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1
    );
    expect(overflows).toBe(false);
    await expect(page.locator(".theme-toggle")).toBeVisible();
  });

  test("the usage list keeps each sentence together with its code", async ({
    page,
  }) => {
    // Each item is a flex row: its text must be one flex item next to the
    // icon, or a <code> in it becomes a column of its own.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/index.html");
    const items = await page.locator(".usage-list li").evaluateAll((lis) =>
      lis.map((li) =>
        [...li.childNodes]
          .filter((node) => node.nodeType === 1 || node.textContent!.trim())
          .map((node) => node.nodeName.toLowerCase())
      )
    );
    expect(items.length).toBeGreaterThan(0);
    for (const children of items) {
      expect(children).toEqual(["svg", "span"]);
    }
  });
});

test.describe("404 page", () => {
  test("renders in the landing-page style with working links", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/404.html");

    await expect(page).toHaveTitle(/Page not found/);
    await expect(page.locator(".notfound-code")).toHaveText("404");
    await expect(page.locator("h1")).toContainText("off the canvas");

    // Shares the site chrome, so it looks like the rest of the site.
    await expect(page.locator("header.nav .brand")).toBeVisible();
    await expect(page.locator("footer.footer")).toBeVisible();

    // Escape routes.
    await expect(page.getByRole("link", { name: /Back to home/i })).toHaveAttribute(
      "href",
      "/"
    );
    await expect(
      page.getByRole("link", { name: /Try the whiteboard/i })
    ).toHaveAttribute("href", "/app.html");

    expect(errors).toEqual([]);
  });

  test("is excluded from search indexing", async ({ page }) => {
    await page.goto("/404.html");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex"
    );
  });

  test("does not overflow horizontally on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/404.html");
    const overflows = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1
    );
    expect(overflows).toBe(false);
  });
});

test.describe("API docs (api.html)", () => {
  test("loads without errors and renders the reference tables", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/api.html");

    await expect(page).toHaveTitle(/API Reference/);
    await expect(page.locator("table").first()).toBeVisible();
    // Attributes, methods, events, theming tables (several of them).
    expect(await page.locator("table").count()).toBeGreaterThanOrEqual(5);
    // Documents the new export methods.
    await expect(page.locator("code", { hasText: "downloadFullViewAsPng" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the pinned CDN path is kept from email obfuscation", async ({ page }) => {
    // `name@0.8.0/…` looks like an e-mail address to Cloudflare, which would
    // replace it with a link to its decoder.
    await page.goto("/api.html");
    const wrapped = await page
      .locator("code", { hasText: "simple-whiteboard@0.8.0/dist/standalone.js" })
      .evaluate((code) => {
        const before = code.previousSibling;
        const after = code.nextSibling;
        return (
          before?.nodeType === Node.COMMENT_NODE &&
          before.textContent === "email_off" &&
          after?.nodeType === Node.COMMENT_NODE &&
          after.textContent === "/email_off"
        );
      });
    expect(wrapped).toBe(true);
  });

  test("the sidebar table of contents links to sections", async ({ page }) => {
    await page.goto("/api.html");
    await page.locator(".docs-nav a", { hasText: "Events" }).click();
    await expect(page.locator("#events")).toBeInViewport();
  });

  test("the nav links back to the app", async ({ page }) => {
    await page.goto("/api.html");
    await expect(page.getByRole("link", { name: "Try it" })).toHaveAttribute(
      "href",
      "/app.html"
    );
  });
});

test.describe("site theme", () => {
  const bodyBackground = (page: import("@playwright/test").Page) =>
    page
      .locator("body")
      .evaluate((el) => getComputedStyle(el).backgroundColor);

  test("follows the OS preference by default", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/index.html");
    const light = await bodyBackground(page);

    await page.emulateMedia({ colorScheme: "dark" });
    const dark = await bodyBackground(page);

    expect(dark).not.toBe(light);
    // No explicit choice was made, so nothing is pinned on <html>.
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
  });

  test("the nav toggle pins a theme and remembers it", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/index.html");
    const light = await bodyBackground(page);

    const toggle = page.locator("[data-theme-toggle]");
    await expect(toggle).toHaveAttribute("aria-label", /dark theme/);
    await toggle.click();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-label", /light theme/);
    const dark = await bodyBackground(page);
    expect(dark).not.toBe(light);

    // The choice survives a reload, and wins over the OS preference.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bodyBackground(page)).toBe(dark);
  });

  test("the embedded whiteboard and its frame follow the dark theme", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/index.html");
    // The mock window is dark like the page, and so is the board inside it.
    const chrome = await page
      .locator(".board-chrome")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(chrome).toBe("rgb(22, 33, 47)");
    await expect(page.locator("#hero-board")).toHaveAttribute("theme", "auto");
    expect(
      await page.evaluate(() =>
        (document.getElementById("hero-board") as any).isDarkTheme()
      )
    ).toBe(true);
  });
});
