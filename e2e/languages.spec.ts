import { test } from "@playwright/test";
import { openApp, drawShape, pressTab, expect } from "./helpers";
import type { Page } from "@playwright/test";

const board = (page: Page) => page.locator("simple-whiteboard");
const menu = (page: Page) => page.locator("simple-whiteboard-menu");

/** Set (or, with `null`, remove) the board's `locale` attribute. */
const setLocale = (page: Page, locale: string | null) =>
  page.evaluate((l) => {
    const app = document.getElementById("app")!;
    if (l === null) {
      app.removeAttribute("locale");
    } else {
      app.setAttribute("locale", l);
    }
  }, locale);

const isApple = (page: Page) =>
  page.evaluate(() =>
    /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
  );

const status = (page: Page) =>
  board(page)
    .locator('[role="status"]')
    .textContent()
    .then((t) => t?.trim().replace(/​/g, ""));

test.describe("languages", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("Portugal and Latin America get their own wording", async ({ page }) => {
    const t = await page.evaluate(async () => {
      const i18n = (document.getElementById("app") as any).getI18nContext();
      const label = async (locale: string, key: string) => {
        await i18n.setLocale(locale);
        return i18n.t(key) as string;
      };
      return {
        pt: await label("pt", "tool-options-delete"),
        ptPT: await label("pt-PT", "tool-options-delete"),
        // Not in pt-PT's file: taken from pt.
        ptPTLabel: await label("pt-PT", "whiteboard-label"),
        ptLabel: await label("pt", "whiteboard-label"),
        es: await label("es", "color-peach"),
        esMX: await label("es-MX", "color-peach"),
        esCL: await label("es-CL", "whiteboard-hint"),
        esCLLabel: await label("es-CL", "whiteboard-label"),
        esLabel: await label("es", "whiteboard-label"),
        esAR: await label("es-AR", "whiteboard-hint"),
        supported: i18n.getSupportedLocales(),
      };
    });
    expect(t.pt).toBe("Excluir");
    expect(t.ptPT).toBe("Eliminar");
    expect(t.ptPTLabel).toBe(t.ptLabel);
    expect(t.es).toBe("Melocotón");
    expect(t.esMX).toBe("Durazno");
    expect(t.esCL).toMatch(/^Presiona Enter/);
    expect(t.esCLLabel).toBe(t.esLabel);
    expect(t.esAR).toMatch(/^Presioná Enter/);
    expect(t.supported).toEqual(
      expect.arrayContaining(["en", "es-AR", "es-MX", "fr", "pt-PT", "tr"])
    );
    // Languages the board has translations for, not a fallback chain.
    expect(t.supported).not.toContain("dev");
  });

  test("the board's lang and the menu follow the language shown", async ({
    page,
  }) => {
    const root = board(page).locator(".root");
    const checked = menu(page).locator(
      '[role="menuitemradio"][aria-checked="true"]'
    );
    const openLanguages = async () => {
      await menu(page).locator(".menu-button").click();
      await menu(page)
        .locator(".menu-item", { hasText: /Language|Idioma|Langue/ })
        .click();
    };

    await setLocale(page, "es-MX");
    await expect(root).toHaveAttribute("lang", "es-MX");
    await openLanguages();
    await expect(checked).toHaveCount(1);
    await expect(checked).toHaveText("Español (MX)");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    // A language the menu does not list: its closest translation.
    await setLocale(page, "en-GB");
    await expect(root).toHaveAttribute("lang", "en");
    await openLanguages();
    await expect(checked).toHaveText("English");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    // An untranslated language is shown, and marked, as English.
    await setLocale(page, "ja");
    await expect(root).toHaveAttribute("lang", "en");

    await setLocale(page, "fr-FR");
    await expect(root).toHaveAttribute("lang", "fr");
    await setLocale(page, null);
    await expect(root).toHaveAttribute("lang", "en");
    await expect(board(page).locator("canvas")).toHaveAttribute(
      "aria-label",
      "Whiteboard drawing area"
    );
  });

  test("the zoom picker follows a language change", async ({ page }) => {
    const button = board(page).locator(".zoom-button");
    await expect(button).toHaveAttribute("aria-label", "Zoom 100%");

    await setLocale(page, "fr");
    // French puts a (narrow no-break) space before the percent sign.
    await expect(button).toHaveAttribute("aria-label", /^Zoom 100\s%$/);
    await button.click();
    await expect(board(page).locator(".zoom-fit")).toHaveText(
      "Ajuster au contenu"
    );
    await page.keyboard.press("Escape");

    await setLocale(page, "tr");
    await expect(button.locator(".zoom-value")).toHaveText("%100");
    await expect(button).toHaveAttribute("aria-label", "Yakınlaştırma %100");
  });

  test("key names follow the language", async ({ page }) => {
    const apple = await isApple(page);
    await setLocale(page, "de");
    const hint = board(page).locator("#whiteboard-hint");
    await expect(hint).toContainText(apple ? "Cmd+A" : "Strg+A");

    // The context menu's shortcuts too.
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "r",
          type: "rect",
          data: { x1: 0, y1: 0, x2: 80, y2: 50, options: {} },
        },
      ]);
      app.setSelectedItemId("r");
      app.shadowRoot.querySelector("canvas").focus();
    });
    await page.keyboard.press("Shift+F10");
    const shortcut = (action: string) =>
      board(page).locator(`[data-action="${action}"] .context-menu-shortcut`);
    await expect(shortcut("copy")).toHaveText(apple ? "⌘C" : "Strg+C");
    await expect(shortcut("delete")).toHaveText(apple ? "⌫" : "Entf");
    await expect(shortcut("front")).toHaveText(
      apple ? "⇧⌘]" : "Strg+Umschalt+]"
    );
  });

  test("an exported file is named in the board's language, at local time", async ({
    page,
  }) => {
    await drawShape(page, "rect", -60, -40, 60, 40);
    await setLocale(page, "fr");
    await menu(page).locator(".menu-button").click();
    await menu(page).locator(".menu-item", { hasText: "Exporter" }).hover();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      menu(page)
        .locator(".submenu-item", { hasText: "La vue actuelle" })
        .click(),
    ]);
    const name = download.suggestedFilename();
    // WebKit on Linux turns the space into an underscore.
    expect(name).toMatch(
      /^tableau[ _]blanc-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.png$/
    );
    // The page's own clock, not UTC.
    const expected = await page.evaluate(() => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
        now.getDate()
      )}T${pad(now.getHours())}`;
    });
    expect(name).toContain(expected);
  });
});

test.describe("what items say, spoken", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("texts, notes and pictures are announced with their words", async ({
    page,
  }) => {
    const src = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 4;
      return canvas.toDataURL("image/png");
    });
    await page.evaluate((src) => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "t",
          type: "text",
          data: {
            x: 0,
            y: 0,
            content: "R&D\n  plan",
            options: { fontSize: 20 },
          },
        },
        {
          id: "s",
          type: "sticky",
          data: {
            x1: 200,
            y1: 0,
            x2: 380,
            y2: 180,
            content: "A".repeat(80),
            fontSize: 16,
          },
        },
        {
          id: "p",
          type: "picture",
          data: { x1: 0, y1: 200, x2: 40, y2: 240, src, alt: "Team photo" },
        },
        {
          id: "r",
          type: "rect",
          data: { x1: 0, y1: 300, x2: 40, y2: 340, options: {} },
        },
      ]);
      app.setCurrentTool("pointer");
      app.shadowRoot.querySelector("canvas").focus();
    }, src);
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(4);

    await page.keyboard.press("Enter");
    // Not escaped: the live region shows text, not HTML.
    await expect
      .poll(() => status(page))
      .toBe("Text: R&D plan selected, 1 of 4");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => status(page))
      .toBe(`Sticky note: ${"A".repeat(60)} selected, 2 of 4`);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => status(page))
      .toBe("Picture: Team photo selected, 3 of 4");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page)).toBe("Rectangle selected, 4 of 4");

    // Deleting says it too.
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.press("Backspace");
    await expect.poll(() => status(page)).toBe("Picture: Team photo deleted");
  });

  test("a picture's description is edited in its options panel", async ({
    page,
  }) => {
    const src = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 4;
      return canvas.toDataURL("image/png");
    });
    await page.evaluate((src) => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "p",
          type: "picture",
          data: { x1: 0, y1: 0, x2: 40, y2: 40, src },
        },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("p");
    }, src);
    const alt = () =>
      page.evaluate(
        () => (document.getElementById("app") as any).exportItems()[0].data.alt
      );
    expect(await alt()).toBeUndefined();

    const field = board(page).getByLabel("Alt text");
    await expect(field).toHaveValue("");
    await field.fill("  A red square ");
    await field.press("Enter");
    await expect.poll(alt).toBe("A red square");

    // One undo step, like any other change.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    await expect.poll(alt).toBeUndefined();
    await expect(field).toHaveValue("");

    // A description from elsewhere is checked like the rest of the data.
    const kept = await page.evaluate((src) => {
      const app = document.getElementById("app") as any;
      const errors: unknown[] = [];
      const error = console.error;
      console.error = (...args: unknown[]) => errors.push(args);
      try {
        app.importItems([
          {
            id: "ok",
            type: "picture",
            data: { x1: 0, y1: 0, x2: 4, y2: 4, src, alt: "Fine" },
          },
          {
            id: "bad",
            type: "picture",
            data: { x1: 0, y1: 0, x2: 4, y2: 4, src, alt: 5 },
          },
          {
            id: "long",
            type: "picture",
            data: { x1: 0, y1: 0, x2: 4, y2: 4, src, alt: "x".repeat(1001) },
          },
        ]);
      } finally {
        console.error = error;
      }
      return app.getItems().map((item: any) => item.getId());
    }, src);
    expect(kept).toEqual(["ok"]);
  });
});

test.describe("menus", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("a submenu stays open while the pointer crosses over to it", async ({
    page,
  }) => {
    await menu(page).locator(".menu-button").click();
    const row = menu(page).locator(".menu-item", { hasText: "Export" });
    await row.hover();
    const entry = menu(page).locator(".submenu-item", {
      hasText: "Current view",
    });
    await expect(entry).toBeVisible();
    const from = (await row.boundingBox())!;
    const to = (await entry.boundingBox())!;
    // Straight across, a pixel at a time, through the gap between them.
    const y = from.y + from.height / 2;
    await page.mouse.move(from.x + from.width - 4, y);
    for (let x = from.x + from.width - 4; x <= to.x + 8; x++) {
      await page.mouse.move(x, y);
    }
    await expect(entry).toBeVisible();
  });

  test("Tab out of an open menu or zoom list keeps the focus in the page", async ({
    page,
    browserName,
  }) => {
    // WebKit on macOS only tabs to every control with Option held.
    const shiftTab =
      browserName === "webkit" && process.platform === "darwin"
        ? "Alt+Shift+Tab"
        : "Shift+Tab";
    // The deepest focused element, which must be a control still shown.
    const focusIsOnBody = () =>
      page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        return !el || el === document.body || !el.checkVisibility();
      });
    const button = menu(page).locator(".menu-button");
    await button.focus();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).locator(".dropdown")).toBeVisible();
    await pressTab(page);
    await expect(menu(page).locator(".dropdown")).toBeHidden();
    expect(await focusIsOnBody()).toBe(false);

    await button.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press(shiftTab);
    await expect(menu(page).locator(".dropdown")).toBeHidden();
    expect(await focusIsOnBody()).toBe(false);

    const zoom = board(page).locator(".zoom-button");
    await zoom.focus();
    await page.keyboard.press("ArrowUp");
    await expect(
      board(page).locator("simple-whiteboard-zoom-select .dropdown")
    ).toBeVisible();
    await page.keyboard.press(shiftTab);
    await expect(
      board(page).locator("simple-whiteboard-zoom-select .dropdown")
    ).toBeHidden();
    expect(await focusIsOnBody()).toBe(false);
  });

  test("reduced motion stops the menu and zoom list animations", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await menu(page).locator(".menu-button").click();
    expect(
      await menu(page)
        .locator(".dropdown")
        .evaluate((el) => getComputedStyle(el).animationName)
    ).toBe("none");
    await page.keyboard.press("Escape");
    const zoom = board(page).locator("simple-whiteboard-zoom-select");
    await zoom.locator(".zoom-button").click();
    expect(
      await zoom
        .locator(".dropdown")
        .evaluate((el) => getComputedStyle(el).animationName)
    ).toBe("none");
    expect(
      await zoom
        .locator(".zoom-chevron")
        .evaluate((el) => getComputedStyle(el).transitionDuration)
    ).toBe("0s");
  });
});

test.describe("controls", () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
  });

  test("names are not read again as descriptions", async ({
    page,
    browserName,
  }) => {
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("pen")
    );
    // The tooltip repeats the button's name, and the draw hint is only its
    // description: neither is read on its own.
    await expect(board(page).locator("#tools-tooltip")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    await expect(board(page).locator("#toolbar-draw-hint")).toBeHidden();

    // Chromium's own accessibility tree (a title next to an identical
    // aria-label becomes a repeated description there).
    test.skip(browserName !== "chromium", "Chromium accessibility tree");
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    const described = Object.fromEntries(
      nodes
        .filter((node: any) =>
          ["Undo", "Zoom 100%", "Color: Custom color"].includes(
            node.name?.value
          )
        )
        .map((node: any) => [node.name.value, node.description?.value ?? ""])
    );
    expect(described).toEqual({
      Undo: "",
      "Zoom 100%": "",
      "Color: Custom color": "",
    });
  });

  test("the custom colour picker holds the colour in use", async ({ page }) => {
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.getToolInstance("pen").updateCurrentOptions({ color: "#ff1a40" });
      app.setCurrentTool("pen");
    });
    await expect(board(page).locator(".color-custom")).toHaveValue("#ff1a40");
  });

  test("the new text and note panels show what new items get", async ({
    page,
  }) => {
    const panel = board(page).locator(".tools-options");
    for (const tool of ["text", "sticky"]) {
      await page.evaluate(
        (t) => (document.getElementById("app") as any).setCurrentTool(t),
        tool
      );
      await expect(panel.locator('input[type="range"]')).toHaveCount(1);
      await expect(panel.locator('[role="radiogroup"]')).toHaveCount(1);
      await panel.locator('input[type="range"]').fill("32");
      const options = await page.evaluate(
        (t) =>
          (document.getElementById("app") as any)
            .getToolInstance(t)
            .getCurrentOptions(),
        tool
      );
      expect(options.fontSize).toBe(32);
      // The panel stays a panel for new items: nothing to delete.
      await expect(panel.locator(".button-delete")).toHaveCount(0);
    }
  });

  test("a size field with nothing to set looks disabled", async ({ page }) => {
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.importItems([
        {
          id: "l",
          type: "line",
          data: { x1: 0, y1: 0, x2: 100, y2: 0, options: {} },
        },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("l");
    });
    const fields = board(page).locator(".size-field input");
    await expect(fields.nth(1)).toBeDisabled();
    const style = (i: number) =>
      fields.nth(i).evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.borderTopStyle].join(" ");
      });
    expect(await style(1)).not.toBe(await style(0));
  });

  test("the options panel stays clear of the footer on a short board", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.style.height = "420px";
      app.importItems([
        {
          id: "r",
          type: "rect",
          data: { x1: 0, y1: 0, x2: 100, y2: 60, options: {} },
        },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("r");
    });
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.getElementById("app") as any).getViewSize().height
        )
      )
      .toBe(420);
    const panel = (await board(page).locator(".tools-options").boundingBox())!;
    const footer = (await board(page).locator(".footer-tools").boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(footer.y);
  });

  test("forced colours keep the focused swatch, slider and disabled field apart", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "forced colours emulation");
    await page.emulateMedia({ forcedColors: "active" });
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("pen")
    );
    const chosen = board(page)
      .locator('[role="radio"][aria-checked="true"]')
      .first();
    const look = () =>
      chosen.evaluate((el) => {
        const s = getComputedStyle(el);
        return { outline: s.outlineStyle, ring: s.boxShadow };
      });
    const unfocused = await look();
    expect(unfocused.ring).not.toBe("none");
    await chosen.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    const focused = await look();
    expect(focused.ring).not.toBe("none");
    expect(focused.outline).not.toBe(unfocused.outline);

    const slider = board(page).locator('.tools-options input[type="range"]');
    expect(
      await slider.evaluate((el) => [
        getComputedStyle(el).forcedColorAdjust,
        getComputedStyle(el).getPropertyValue("--sw-swatch-outline").trim(),
      ])
    ).toEqual(["none", "CanvasText"]);
  });
});
