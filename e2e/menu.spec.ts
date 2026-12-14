import { test, openApp, animationsDone, expect } from "./helpers";
import type { Page } from "@playwright/test";

test.describe("menu & i18n (app.html)", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("the hamburger menu opens and closes", async ({ page }) => {
    const menu = page.locator("simple-whiteboard-menu");
    const dropdown = menu.locator(".dropdown");
    await expect(dropdown).toBeHidden();
    await menu.locator(".menu-button").click();
    await expect(dropdown).toBeVisible();
    await menu.locator(".menu-button").click();
    await expect(dropdown).toBeHidden();
  });

  test("the Export submenu offers exactly three options", async ({ page }) => {
    const menu = page.locator("simple-whiteboard-menu");
    await menu.locator(".menu-button").click();
    // The row is a button; its submenu is a sibling inside the same wrapper.
    const exportItem = menu
      .locator(".menu-item-wrap", { hasText: "Export" })
      .first();
    await exportItem.hover();
    await expect(exportItem.locator(".submenu-item")).toHaveCount(3);
    // Present is not enough — the panel has to actually be on screen.
    await expect(exportItem.locator(".submenu-item").first()).toBeVisible();
  });

  test("switching the language translates the menu labels", async ({ page }) => {
    const menu = page.locator("simple-whiteboard-menu");
    await menu.locator(".menu-button").click();
    await expect(menu.locator(".menu-item", { hasText: "Export" })).toBeVisible();

    // Open the Language submenu and pick French.
    await menu.locator(".menu-item", { hasText: "Language" }).hover();
    await menu.locator(".submenu-item", { hasText: "Français" }).first().click();

    // Re-open the menu: labels should now be in French.
    await menu.locator(".menu-button").click();
    await expect(menu.locator(".menu-item", { hasText: "Exporter" })).toBeVisible();
  });

  test("regional locales fall back to their base language", async ({
    page,
  }) => {
    const labels = await page.evaluate(async () => {
      const i18n = (document.getElementById("app") as any).getI18nContext();
      const label = async (locale: string, key = "whiteboard-label") => {
        await i18n.setLocale(locale);
        return i18n.t(key) as string;
      };
      const out = {
        en: await label("en"),
        fr: await label("fr"),
        frFR: await label("fr-FR"),
        ptBR: await label("pt-BR"),
        pt: await label("pt"),
        esMX: await label("es-MX"),
        es: await label("es"),
        // es-AR keeps its own file, with voseo.
        esAR: await label("es-AR", "tool-pointer-no-item-selected"),
        esPointer: await label("es", "tool-pointer-no-item-selected"),
      };
      await i18n.setLocale("en");
      return out;
    });
    expect(labels.frFR).toBe(labels.fr);
    expect(labels.ptBR).toBe(labels.pt);
    expect(labels.esMX).toBe(labels.es);
    expect(labels.frFR).not.toBe(labels.en);
    expect(labels.esAR).not.toBe(labels.esPointer);
  });

  test("the language picker is present by default", async ({ page }) => {
    const menu = page.locator("simple-whiteboard-menu");
    await menu.locator(".menu-button").click();
    await expect(menu.locator(".menu-item", { hasText: "Language" })).toHaveCount(1);
  });

  test("removing the board keeps the host's own i18n listeners", async ({
    page,
  }) => {
    const calls = await page.evaluate(async () => {
      const app = document.getElementById("app") as any;
      const i18n = app.getI18nContext().getInstance();
      let calls = 0;
      i18n.on("languageChanged", () => calls++);
      app.remove();
      await i18n.changeLanguage("fr");
      return calls;
    });
    expect(calls).toBe(1);
  });

  test("debug mode is off by default", async ({ page }) => {
    await expect(
      page.locator("simple-whiteboard").locator(".footer-tools pre")
    ).toHaveCount(0);
  });

  test("debug mode shows the pointer-coordinate readout", async ({ page }) => {
    // app.html turns on the `debug` attribute when the URL has `?debug`.
    await openApp(page, "/app.html?debug");
    await expect(
      page.locator("simple-whiteboard").locator(".footer-tools pre")
    ).toBeVisible();
  });

  test("the dotted-background attribute round-trips to the property", async ({
    page,
  }) => {
    const read = () =>
      page.evaluate(() => (document.getElementById("app") as any).dottedBackground);
    expect(await read()).toBe(true);

    await page.evaluate(() =>
      document.getElementById("app")!.setAttribute("dotted-background", "false")
    );
    await expect.poll(read).toBe(false);

    await page.evaluate(() =>
      document.getElementById("app")!.setAttribute("dotted-background", "")
    );
    await expect.poll(read).toBe(true);
  });
});

test.describe("board attributes (index.html hero)", () => {
  const openHero = async (page: Page) => {
    await page.goto("/index.html");
    await page.waitForFunction(() => {
      const b = document.getElementById("hero-board") as any;
      return !!b && b.getItems && b.shadowRoot?.querySelector(".tools button");
    });
  };

  test("hide-tool-options keeps the options panel from rendering", async ({
    page,
  }) => {
    await openHero(page);

    // The attribute must have bound to the property.
    expect(
      await page.evaluate(
        () => (document.getElementById("hero-board") as any).hideToolOptions
      )
    ).toBe(true);

    // Draw and select an item; the options panel must still be absent.
    await page.evaluate(() => {
      const b = document.getElementById("hero-board") as any;
      const cc = b.getCoordsContext();
      b.setCurrentTool("rect");
      const a = cc.convertToCanvas(-60, -30);
      const c = cc.convertToCanvas(60, 30);
      b.handleDrawingStart(a.x, a.y);
      b.handleDrawingMove(c.x, c.y);
      b.handleDrawingEnd();
      b.setCurrentTool("pointer");
      b.setSelectedItemId(b.getItems()[0].getId());
    });

    const hasPanel = await page.evaluate(
      () =>
        !!(document.getElementById("hero-board") as any).shadowRoot.querySelector(
          ".tools-options"
        )
    );
    expect(hasPanel).toBe(false);
  });

  test("hide-locale-picker binds and removes the Language menu item", async ({
    page,
  }) => {
    await openHero(page);

    expect(
      await page.evaluate(
        () => (document.getElementById("hero-board") as any).hideLocalePicker
      )
    ).toBe(true);

    const heroMenu = page.locator("#hero-board").locator("simple-whiteboard-menu");
    await expect(heroMenu.locator(".menu-item", { hasText: "Language" })).toHaveCount(
      0
    );
  });
});

test("on a short board the language list stays inside the board", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    (document.getElementById("app") as HTMLElement).style.height = "300px";
  });
  const menu = page.locator("simple-whiteboard-menu");
  await menu.locator(".menu-button").click();
  await menu.locator(".menu-item", { hasText: "Language" }).hover();
  const list = menu.locator(".submenu-scroll").last();
  await expect(list).toBeVisible();
  // Measured once it has popped in: mid-animation it is scaled down.
  await animationsDone(list);
  const bottoms = await list.evaluate((el) => ({
    list: el.getBoundingClientRect().bottom,
    board: document.getElementById("app")!.getBoundingClientRect().bottom,
  }));
  expect(bottoms.list).toBeLessThanOrEqual(bottoms.board + 0.5);
});

test("on a narrow board, submenus open inside the menu", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const app = document.getElementById("app") as HTMLElement;
    app.style.width = "320px";
    app.style.height = "568px";
  });
  const menu = page.locator("simple-whiteboard-menu");
  await menu.locator(".menu-button").click();
  for (const name of ["Export", "Language"]) {
    await menu.locator(".menu-item", { hasText: name }).first().click();
    const list = menu.locator(".menu-item-wrap.open > .submenu");
    await expect(list).toBeVisible();
    // Measured once it has popped in: mid-animation it is scaled down.
    await animationsDone(list);
    const sides = await list.evaluate((el) => ({
      right: el.getBoundingClientRect().right,
      bottom: el.getBoundingClientRect().bottom,
      board: document.getElementById("app")!.getBoundingClientRect(),
    }));
    expect(sides.right).toBeLessThanOrEqual(sides.board.right + 0.5);
    expect(sides.bottom).toBeLessThanOrEqual(sides.board.bottom + 0.5);
  }
});

test("the menu is not announced as an empty list", async ({ page }) => {
  await openApp(page);
  const snapshot = await page
    .locator("simple-whiteboard-menu")
    .ariaSnapshot();
  expect(snapshot).not.toMatch(/^- list/m);
  expect(snapshot).toContain('button "Menu"');
});
