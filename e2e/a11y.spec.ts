import AxeBuilder from "@axe-core/playwright";
import { test, openApp, pressTab, animationsDone, expect } from "./helpers";

/** WCAG 2.0, 2.1 and 2.2 A + AA violations on whatever is rendered. */
const violations = async (page: import("@playwright/test").Page) => {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return result.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.length} node(s))`
  );
};

/** Put the demo board on a theme, and wait for it to be drawn. */
const setTheme = (page: import("@playwright/test").Page, theme: string) =>
  page.evaluate(async (t) => {
    const app = document.getElementById("app") as any;
    app.theme = t;
    await app.updateComplete;
  }, theme);

/**
 * Wait for a page to settle before checking it: loaded, its fonts ready, its
 * custom elements rendered, and every animation that ends (fade-ins) done.
 */
const settle = (page: import("@playwright/test").Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.querySelectorAll("*")]
        .filter((el) => el.localName.includes("-"))
        .map(async (el) => {
          await customElements.whenDefined(el.localName);
          await (el as any).updateComplete;
        })
    );
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined))
    );
  });

/** What currently has focus, looked up through shadow roots. */
const focused = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const deep = (root: Document | ShadowRoot): Element | null => {
      const el = (root as { activeElement?: Element | null }).activeElement;
      const nested = (el as HTMLElement | null)?.shadowRoot;
      return nested?.activeElement ? deep(nested) : el ?? null;
    };
    const el = deep(document);
    if (!el) return "none";
    return (
      el.getAttribute("aria-label") ||
      (el as HTMLElement).title ||
      (el.textContent || "").trim().slice(0, 30)
    );
  });

test.describe("accessibility", () => {
  for (const path of ["/index.html", "/api.html", "/404.html", "/app.html"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} has no WCAG violations (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await settle(page);
        expect(await violations(page)).toEqual([]);
      });
    }
  }

  for (const path of ["/index.html", "/api.html", "/404.html", "/app.html"]) {
    test(`${path} is clean and does not scroll sideways at 320px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await settle(page);
      expect(await violations(page)).toEqual([]);
      // Whatever sticks out past the right edge (and is not clipped).
      const sticking = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((el) => {
            const box = el.getBoundingClientRect();
            if (box.width === 0 || box.right <= window.innerWidth + 0.5) {
              return false;
            }
            for (let p = el.parentElement; p; p = p.parentElement) {
              if (
                getComputedStyle(p).overflowX !== "visible" &&
                p.getBoundingClientRect().right <= window.innerWidth + 0.5
              ) {
                return false;
              }
            }
            return true;
          })
          .map(
            (el) =>
              `${el.parentElement?.className} > ${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? "").trim().slice(0, 40)}"`
          )
      );
      expect(sticking).toEqual([]);
    });
  }

  for (const theme of ["light", "dark"] as const) {
    // One test per panel, so a failure names it and stays within the time
    // limit on a slow runner.
    for (const tool of ["rect", "pen", "text", "sticky", "picture", "eraser"]) {
      test(`the ${tool} options panel is clean (${theme})`, async ({ page }) => {
        await openApp(page);
        await setTheme(page, theme);
        await page.evaluate(async (t) => {
          const app = document.getElementById("app") as any;
          app.setCurrentTool(t);
          await app.updateComplete;
        }, tool);
        expect(await violations(page)).toEqual([]);
      });
    }

    // The panel of a selected item: size and angle fields, stacking order,
    // delete; then of several items.
    for (const [what, ids] of [
      ["an item", ["a"]],
      ["a flat line", ["b"]],
      ["several items", ["a", "b"]],
    ] as const) {
      test(`the panel of ${what} is clean (${theme})`, async ({ page }) => {
        await openApp(page);
        await setTheme(page, theme);
        await page.evaluate(async (ids) => {
          const app = document.getElementById("app") as any;
          app.importItems([
            {
              id: "a",
              type: "rect",
              data: { x1: 0, y1: 0, x2: 100, y2: 60, options: {} },
            },
            {
              id: "b",
              type: "line",
              data: { x1: 200, y1: 0, x2: 300, y2: 0, options: {} },
            },
          ]);
          app.setCurrentTool("pointer");
          app.setSelectedItemIds(ids);
          await app.updateComplete;
        }, ids as unknown as string[]);
        expect(await violations(page)).toEqual([]);
      });
    }

    // Checked once they have popped in, as they are read.
    test(`the open menu is clean (${theme})`, async ({ page }) => {
      await openApp(page);
      await setTheme(page, theme);
      await page.locator("simple-whiteboard-menu .menu-button").click();
      await page.locator("simple-whiteboard-menu .menu-item").first().click();
      const submenu = page.locator(
        "simple-whiteboard-menu .menu-item-wrap.open > .submenu"
      );
      await expect(submenu).toBeVisible();
      await animationsDone(page.locator("simple-whiteboard-menu .dropdown"));
      expect(await violations(page)).toEqual([]);
    });

    test(`the open zoom picker is clean (${theme})`, async ({ page }) => {
      await openApp(page);
      await setTheme(page, theme);
      await page.locator(".footer-tools .zoom-button").click();
      const list = page.locator(".footer-tools .dropdown");
      await expect(list).toBeVisible();
      await animationsDone(list);
      expect(await violations(page)).toEqual([]);
    });

    test(`the confirmation dialog is modal and clean (${theme})`, async ({ page }) => {
      await openApp(page);
      await setTheme(page, theme);
      // Something to lose, so the clear tool asks first.
      await page.evaluate(() => {
        const app = document.getElementById("app") as any;
        app.setCurrentTool("rect");
      });
      const board = (await page.locator("simple-whiteboard").boundingBox())!;
      await page.mouse.move(board.x + 300, board.y + 260);
      await page.mouse.down();
      await page.mouse.move(board.x + 400, board.y + 340, { steps: 4 });
      await page.mouse.up();

      await page.locator("simple-whiteboard").locator(".tools button").last().click();
      const dialog = page.locator("simple-whiteboard").locator("dialog.confirm");
      await expect(dialog).toBeVisible();
      // Check the dialog as it is read, once it has faded in: mid-animation its
      // text is still translucent.
      await dialog.evaluate((d) =>
        Promise.all(d.getAnimations().map((animation) => animation.finished))
      );

      // Modal: the platform keeps focus inside and the board inert.
      expect(
        await page.evaluate(() => {
          const app = document.getElementById("app") as any;
          return app.shadowRoot.querySelector("dialog").matches(":modal");
        })
      ).toBe(true);
      expect(await violations(page)).toEqual([]);

      // Closing hands focus back to the button that opened it.
      await page.keyboard.press("Escape");
      expect(await focused(page)).toBe("Clear whiteboard");
    });
  }

  test("with reduced motion, the confirmation dialog does not animate", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    await page.evaluate(() =>
      (document.getElementById("app") as any).importItems([
        {
          id: "a",
          type: "rect",
          data: { x1: 0, y1: 0, x2: 100, y2: 60, options: {} },
        },
      ])
    );
    await page.locator("simple-whiteboard").locator(".tools button").last().click();
    const dialog = page.locator("simple-whiteboard").locator("dialog.confirm");
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((d) => d.getAnimations({ subtree: true }).length)
    ).toBe(0);
  });

  test("the site can be entered with a skip link", async ({ page }) => {
    await page.goto("/index.html");
    await pressTab(page);
    expect(await focused(page)).toBe("Skip to content");
    await page.keyboard.press("Enter");
    expect(new URL(page.url()).hash).toBe("#main");
  });

  test("dismissing the hero gate hands focus to the board", async ({ page }) => {
    await page.goto("/index.html");
    await page.waitForFunction(() => {
      const board = document.getElementById("hero-board") as any;
      return board?.shadowRoot?.querySelectorAll(".tools button").length === 8;
    });

    // Covered by the gate, the board cannot take the focus.
    const hero = page.locator("#hero-board");
    expect(await hero.evaluate((el) => (el as HTMLElement).inert)).toBe(true);

    await page.locator(".board-gate").focus();
    await page.keyboard.press("Enter");
    expect(await hero.evaluate((el) => (el as HTMLElement).inert)).toBe(false);

    // The button that had focus is gone, so focus moves onto the board itself
    // instead of being dropped back to the top of the page.
    expect(await focused(page)).toBe("Whiteboard drawing area");
    // And the dismissed gate leaves the tab order rather than lingering
    // invisible but focusable.
    await expect
      .poll(() =>
        page
          .locator(".board-gate")
          .evaluate((el) => getComputedStyle(el as HTMLElement).visibility)
      )
      .toBe("hidden");
  });

  test("the toolbar is one tab stop, walked with the arrows", async ({
    page,
  }) => {
    await openApp(page);
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.shadowRoot.querySelector('.tools button[tabindex="0"]').focus();
    });
    // The tab stop is on the active tool, the selection tool at load.
    expect(await focused(page)).toBe("Selection");
    await page.keyboard.press("ArrowLeft");
    expect(await focused(page)).toBe("Move (view)");
    await page.keyboard.press("ArrowRight");
    expect(await focused(page)).toBe("Selection");
    await page.keyboard.press("Home");
    expect(await focused(page)).toBe("Move (view)");
    await page.keyboard.press("Enter");
    expect(
      await page.evaluate(() =>
        (document.getElementById("app") as any).getCurrentTool()
      )
    ).toBe("move");
  });

  test("items can be selected, moved and deleted from the keyboard", async ({
    page,
  }) => {
    await openApp(page);
    const board = (await page.locator("simple-whiteboard").boundingBox())!;
    // Drawing is a pointer gesture; everything after it is keyboard-only.
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("rect")
    );
    await page.mouse.move(board.x + 300, board.y + 260);
    await page.mouse.down();
    await page.mouse.move(board.x + 430, board.y + 370, { steps: 4 });
    await page.mouse.up();
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("pointer")
    );

    const status = () =>
      page
        .locator("simple-whiteboard")
        .locator('[role="status"]')
        .textContent();
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.shadowRoot.querySelector("canvas").focus();
    });

    await page.keyboard.press("Enter");
    expect((await status())?.trim()).toContain("1 of 1");

    const before = await page.evaluate(
      () =>
        (document.getElementById("app") as any).getSelectedItem().getBoundingBox()
          .x
    );
    await page.keyboard.press("Shift+ArrowRight");
    const after = await page.evaluate(
      () =>
        (document.getElementById("app") as any).getSelectedItem().getBoundingBox()
          .x
    );
    expect(after).toBeGreaterThan(before);

    await page.keyboard.press("Backspace");
    expect(
      await page.evaluate(
        () => (document.getElementById("app") as any).getItems().length
      )
    ).toBe(0);
  });

  test("the menu and the zoom picker open from the keyboard", async ({
    page,
  }) => {
    await openApp(page);
    const menuButton = page.locator("simple-whiteboard-menu .menu-button");
    await menuButton.focus();
    const buttonLabel = await focused(page);

    // Enter opens the menu on its first entry, which opens its submenu.
    await page.keyboard.press("Enter");
    const first = page.locator("simple-whiteboard-menu .menu-item").first();
    await expect(first).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(
      page
        .locator("simple-whiteboard-menu .menu-item-wrap.open .submenu-item")
        .first()
    ).toBeFocused();

    // Left closes the submenu on its entry; Right opens it again.
    await page.keyboard.press("ArrowLeft");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(first).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(first).toHaveAttribute("aria-expanded", "true");

    // Escape closes the submenu, then the menu, back on its button.
    await page.keyboard.press("Escape");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menuButton).toBeFocused();
    expect(await focused(page)).toBe(buttonLabel);

    // The arrow keys open it too, and wrap around its entries.
    await page.keyboard.press("ArrowUp");
    const entries = page.locator(
      "simple-whiteboard-menu .dropdown > li > .menu-item"
    );
    await expect(entries.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(entries.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(entries.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(entries.first()).toBeFocused();

    // Tab leaves the menu, closing it.
    await pressTab(page);
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");

    // The zoom list opens on the current level; Home goes to "Fit to
    // content", the first entry, and the lowest level comes next.
    const zoomButton = page.locator(
      "simple-whiteboard-zoom-select .zoom-button"
    );
    await zoomButton.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.locator("simple-whiteboard-zoom-select .zoom-item.active")
    ).toBeFocused();
    await page.keyboard.press("Home");
    await expect(
      page.locator("simple-whiteboard-zoom-select .zoom-fit")
    ).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(
      await page.evaluate(() =>
        (document.getElementById("app") as any).getCoordsContext().getZoom()
      )
    ).toBe(0.25);
    await expect(zoomButton).toBeFocused();

    // The arrow keys on the list stay out of the board (no nudging).
    await page.keyboard.press("ArrowUp");
    const levels = page.locator("simple-whiteboard-zoom-select .zoom-item");
    await expect(levels.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(levels.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(zoomButton).toBeFocused();
  });

  test("the chosen tool and colour still show in forced colours", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "forced colours emulation");
    await page.emulateMedia({ forcedColors: "active" });
    await openApp(page);
    await page.evaluate(() =>
      (document.getElementById("app") as any).setCurrentTool("rect")
    );
    const board = page.locator("simple-whiteboard");
    const style = (selector: string, property: string) =>
      board
        .locator(selector)
        .first()
        .evaluate(
          (el, p) => getComputedStyle(el).getPropertyValue(p),
          property
        );
    // The active tool keeps a background of its own, unlike the others.
    expect(await style(".tools .tools--active", "background-color")).not.toBe(
      await style(".tools button:not(.tools--active)", "background-color")
    );
    // The chosen swatch is outlined, and the swatches keep their colour.
    expect(
      await style('[role="radio"][aria-checked="true"]', "outline-style")
    ).toBe("solid");
    expect(await style('[role="radio"]', "forced-color-adjust")).toBe("none");
  });

  test("focus is never trapped inside the board", async ({ page }) => {
    await openApp(page);
    const stops: string[] = [];
    for (let i = 0; i < 25; i++) {
      await pressTab(page);
      stops.push(await focused(page));
    }
    // Reaching the page's own links proves focus leaves the component.
    expect(stops.some((s) => s.includes("Home") || s.includes("GitHub"))).toBe(
      true
    );
  });
  test("the board's hint names the keyboard shortcuts", async ({ page }) => {
    await openApp(page);
    const hint = await page.evaluate(() => {
      const root = (document.getElementById("app") as HTMLElement).shadowRoot!;
      const canvas = root.querySelector("canvas")!;
      const id = canvas.getAttribute("aria-describedby")!;
      return root.getElementById(id)!.textContent!.trim();
    });
    const apple = await page.evaluate(() =>
      /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
    );
    expect(hint).toContain(apple ? "Cmd+A" : "Ctrl+A");
    expect(hint).toContain("Shift+F10");
    expect(hint).not.toContain("{{");
  });

  test("the board's text is marked with the board's language", async ({
    page,
  }) => {
    await openApp(page);
    const root = page.locator("simple-whiteboard").locator(".root");
    await page.evaluate(() =>
      document.getElementById("app")!.setAttribute("locale", "en")
    );
    await expect(root).toHaveAttribute("lang", "en");
    await page.evaluate(() =>
      document.getElementById("app")!.setAttribute("locale", "fr")
    );
    await expect(root).toHaveAttribute("lang", "fr");
  });

  test("the canvas is a whiteboard application for screen readers", async ({
    page,
  }) => {
    await openApp(page);
    const canvas = page.locator("simple-whiteboard").locator("canvas");
    await expect(canvas).toHaveAttribute("role", "application");
    await expect(canvas).toHaveAttribute("aria-roledescription", "whiteboard");
  });

  test("the Clear button is an action, not a toggle", async ({ page }) => {
    await openApp(page);
    const clear = page
      .locator("simple-whiteboard")
      .getByRole("button", { name: "Clear whiteboard" });
    expect(await clear.getAttribute("aria-pressed")).toBeNull();
    await expect(
      page.locator("simple-whiteboard").getByRole("button", { name: "Draw" })
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("the zoom button names its level, and picking one keeps the focus", async ({
    page,
  }) => {
    await openApp(page);
    const zoom = page.locator("simple-whiteboard-zoom-select");
    const button = zoom.locator(".zoom-button");
    await expect(button).toHaveAttribute("aria-label", "Zoom 100%");
    await button.click();
    await zoom.locator(".zoom-item", { hasText: "150%" }).focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-label", "Zoom 150%");
    expect(await focused(page)).toBe("Zoom 150%");
  });

  test("the panel keeps the focus and says what its buttons did", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    const status = () =>
      board.locator('[role="status"]').textContent().then((t) => t?.trim());
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const rect = (id: string, x: number) => ({
        id,
        type: "rect",
        data: { x1: x, y1: 0, x2: x + 50, y2: 50, options: {} },
      });
      app.importItems([rect("a", -100), rect("b", 100)]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("a");
    });

    // Arrange: the button disables itself once used, and keeps the focus.
    const front = board.getByRole("button", { name: "Bring to front" });
    await front.focus();
    await page.keyboard.press("Enter");
    await expect.poll(status).toBe("Stacking order changed");
    await expect(front).toHaveAttribute("aria-disabled", "true");
    expect(await focused(page)).toBe("Bring to front");

    // Undo, until there is nothing left: the button keeps the focus too.
    const undo = board.getByRole("button", { name: "Undo" });
    await undo.focus();
    await page.keyboard.press("Enter");
    await expect.poll(status).toBe("Undone");
    await expect(undo).toHaveAttribute("aria-disabled", "true");
    expect(await focused(page)).toBe("Undo");
    await page.keyboard.press("ControlOrMeta+Shift+z");

    // Delete: the button goes with the item, the focus goes to the board.
    await page.evaluate(() =>
      (document.getElementById("app") as any).setSelectedItemId("b")
    );
    await board.locator(".tools-options .button-delete").focus();
    await page.keyboard.press("Enter");
    await expect.poll(status).toBe("Rectangle deleted");
    expect(await focused(page)).toBe("Whiteboard drawing area");

    // Keyboard undo is announced as well.
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(status).toBe("Undone");
  });

  test("colour and language names are in their own language", async ({
    page,
  }) => {
    await openApp(page);
    const board = page.locator("simple-whiteboard");
    await expect(
      board.locator("simple-whiteboard-menu").locator('[lang="fr"]')
    ).toHaveText("Français");
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setAttribute("locale", "de");
      app.importItems([
        { id: "a", type: "rect", data: { x1: 0, y1: 0, x2: 50, y2: 50, options: {} } },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("a");
    });
    await expect(
      board.locator('simple-whiteboard-color-select[label="Schwarz"]').first()
    ).toBeAttached();
    await expect(
      board.locator("simple-whiteboard-menu").locator(".menu-button")
    ).toHaveAttribute("aria-label", "Menü");
  });
});
