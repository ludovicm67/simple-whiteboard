import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  openApp,
  setTool,
  worldToClient,
  itemCount,
  selectedId,
  pressTab,
  expect,
} from "./helpers";

const board = (page: Page) => page.locator("simple-whiteboard");
const editors = (page: Page) => board(page).locator("textarea");

const importItems = (page: Page, items: object[]) =>
  page.evaluate((list) => {
    const app = document.getElementById("app") as any;
    app.importItems(list);
    app.draw();
  }, items);

const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  );

/** The alpha of the board's canvas at a world point, once drawn. */
const alphaAtWorld = async (page: Page, wx: number, wy: number) => {
  await nextFrames(page);
  return page.evaluate(
    ([x, y]) => {
      const app = document.getElementById("app") as any;
      const canvas = app.getCanvasElement() as HTMLCanvasElement;
      const ratio = app.getPixelRatio();
      const p = app.getCoordsContext().convertToCanvas(x, y);
      return canvas
        .getContext("2d")!
        .getImageData(Math.round(p.x * ratio), Math.round(p.y * ratio), 1, 1)
        .data[3];
    },
    [wx, wy]
  );
};

/** How many pixels of the board's canvas are inked in a world rectangle. */
const inkInWorld = async (
  page: Page,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) => {
  await nextFrames(page);
  return page.evaluate(
    ([ax, ay, bx, by]) => {
      const app = document.getElementById("app") as any;
      const canvas = app.getCanvasElement() as HTMLCanvasElement;
      const ratio = app.getPixelRatio();
      const coords = app.getCoordsContext();
      const a = coords.convertToCanvas(ax, ay);
      const b = coords.convertToCanvas(bx, by);
      const { data } = canvas
        .getContext("2d")!
        .getImageData(
          Math.round(a.x * ratio),
          Math.round(a.y * ratio),
          Math.round((b.x - a.x) * ratio),
          Math.round((b.y - a.y) * ratio)
        );
      let inked = 0;
      for (let i = 3; i < data.length; i += 4) {
        inked += data[i] > 0 ? 1 : 0;
      }
      return inked;
    },
    [x1, y1, x2, y2]
  );
};

/**
 * Run an export in the page, catching the downloaded image instead of saving
 * it, and read some of its pixels (as [r, g, b, a]).
 */
const captureExport = (
  page: Page,
  run: string,
  points: [number, number][] = []
) =>
  page.evaluate(
    async ([code, at]) => {
      const app = document.getElementById("app") as any;
      const urls: string[] = [];
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        urls.push(this.href);
      };
      try {
        await new Function("app", `return (${code})`)(app);
      } finally {
        HTMLAnchorElement.prototype.click = click;
      }
      if (urls.length === 0) {
        return null;
      }
      const image = new Image();
      image.src = urls[0];
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return {
        width: image.width,
        height: image.height,
        pixels: (at as [number, number][]).map(([x, y]) => [
          ...context.getImageData(x, y, 1, 1).data,
        ]),
      };
    },
    [run, points] as const
  );

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test.describe("text and note editors", () => {
  for (const tool of ["text", "sticky"]) {
    test(`a new ${tool} takes the keys at once`, async ({ page }) => {
      // Focused as the item is made, not at the next redraw: keys typed
      // straight after the click are not lost.
      const focused = await page.evaluate((name) => {
        const app = document.getElementById("app") as any;
        app.setCurrentTool(name);
        app.handleDrawingStart(400, 300);
        app.handleDrawingEnd();
        return app.shadowRoot.activeElement?.tagName;
      }, tool);
      expect(focused).toBe("TEXTAREA");

      // With the mouse too: the canvas, pressed, does not keep the focus.
      await page.keyboard.press("Escape");
      await setTool(page, tool);
      const at = await worldToClient(page, 100, 100);
      await page.mouse.click(at.x, at.y);
      await expect(editors(page)).toBeFocused();
      await page.keyboard.type("Hi");
      await expect(editors(page)).toHaveValue("Hi");
    });
  }

  test("only the item being edited has an editor", async ({ page }) => {
    await importItems(page, [
      { id: "t1", type: "text", data: { x: -200, y: 0, content: "One", options: { fontSize: 20 } } },
      { id: "t2", type: "text", data: { x: 0, y: 0, content: "Two", options: { fontSize: 20 } } },
      { id: "s1", type: "sticky", data: { x1: 100, y1: 100, x2: 220, y2: 220, content: "Note", fontSize: 16 } },
    ]);
    await nextFrames(page);
    await expect(editors(page)).toHaveCount(0);

    await page.evaluate(() => (document.getElementById("app") as any).editItem("t2"));
    await expect(editors(page)).toHaveCount(1);
    await expect(board(page).locator("#simple-whiteboard-text-tool-edit-zone")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editors(page)).toHaveCount(0);

    await page.evaluate(() => (document.getElementById("app") as any).editItem("s1"));
    await expect(editors(page)).toHaveCount(1);
    await expect(editors(page)).toBeFocused();
  });

  test("the text editor follows the zoom", async ({ page }) => {
    await importItems(page, [
      { id: "t", type: "text", data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).editItem("t"));
    const editor = editors(page);
    await expect(editor).toBeFocused();
    const width = async () =>
      editor.evaluate((e: HTMLTextAreaElement) => parseFloat(e.style.width));
    const before = await width();
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setZoom(2);
      app.draw();
    });
    await expect.poll(width).toBeCloseTo(before * 2, 0);
  });

  test("the editors are labelled in the current language", async ({ page }) => {
    await importItems(page, [
      { id: "t", type: "text", data: { x: -100, y: -20, content: "Hello", options: { fontSize: 20 } } },
      { id: "s", type: "sticky", data: { x1: 100, y1: 100, x2: 220, y2: 220, content: "Note", fontSize: 16 } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).editItem("t"));
    await expect(editors(page)).toHaveAttribute("aria-label", "Edit your text");
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.setAttribute("locale", "fr");
      app.draw();
    });
    await expect(editors(page)).toHaveAttribute("aria-label", "Modifiez votre texte");
    await page.evaluate(() => (document.getElementById("app") as any).editItem("s"));
    // The text's editor goes as the note is selected, at the next redraw.
    await expect(editors(page)).toHaveCount(1);
    await expect(editors(page)).toHaveAttribute("aria-label", "Modifier la note");
  });

  test("Tab moves on from a note's editor, ending the editing", async ({
    page,
  }) => {
    await importItems(page, [
      { id: "s", type: "sticky", data: { x1: 100, y1: 100, x2: 220, y2: 220, content: "Note", fontSize: 16 } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).editItem("s"));
    await expect(editors(page)).toBeFocused();
    await page.keyboard.type("!");
    await pressTab(page);
    await expect(editors(page)).toHaveCount(0);
    const content = await page.evaluate(
      () => (document.getElementById("app") as any).getItemById("s").getContent()
    );
    expect(content).toBe("Note!");
    // The focus moved on: not lost to the page.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });

  test("resizing a note while editing it keeps the focus in its editor", async ({
    page,
  }) => {
    await importItems(page, [
      { id: "s", type: "sticky", data: { x1: 0, y1: 0, x2: 200, y2: 200, content: "Note", fontSize: 16 } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).editItem("s"));
    await expect(editors(page)).toBeFocused();
    const from = await worldToClient(page, 200, 200);
    const to = await worldToClient(page, 260, 260);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    const box = await page.evaluate(() =>
      (document.getElementById("app") as any).getItemById("s").getBounds()
    );
    expect(box.width).toBeGreaterThan(240);
    await expect(editors(page)).toBeFocused();
    await page.keyboard.type("!");
    await expect(editors(page)).toHaveValue("Note!");

    // A press on the empty board ends the editing, and the board keeps the
    // focus.
    const away = await worldToClient(page, -200, -200);
    await page.mouse.click(away.x, away.y);
    await expect(editors(page)).toHaveCount(0);
    await expect(board(page).locator("canvas")).toBeFocused();
  });

  test("a turned text stays in place as it grows", async ({ page }) => {
    await importItems(page, [
      { id: "t", type: "text", data: { x: 0, y: 0, rotation: 90, content: "Hi", options: { fontSize: 20 } } },
    ]);
    // Where the start of the text shows on the board.
    const anchor = () =>
      page.evaluate(() => {
        const item = (document.getElementById("app") as any).getItemById("t");
        const { x, y } = item.export().data;
        const box = item.getBoundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        // Turned a quarter clockwise around the middle of the box.
        return { x: cx - (y - cy), y: cy + (x - cx) };
      });
    const before = await anchor();
    await page.evaluate(() => (document.getElementById("app") as any).editItem("t"));
    await expect(editors(page)).toBeFocused();
    await page.keyboard.type(" there, a longer text");
    await expect(editors(page)).toHaveValue("Hi there, a longer text");
    const after = await anchor();
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });
});

test.describe("on a right-to-left page", () => {
  test("texts are drawn in their box, and editors follow their content", async ({
    page,
  }) => {
    await page.evaluate(() => {
      document.documentElement.setAttribute("dir", "rtl");
      // No dots, so all the ink is the text's.
      (document.getElementById("app") as any).dottedBackground = false;
    });
    await importItems(page, [
      { id: "t", type: "text", data: { x: 0, y: 0, content: "WWWWWW", options: { fontSize: 40 } } },
    ]);
    // The text starts at its point and runs to the right.
    expect(await inkInWorld(page, 2, 0, 200, 50)).toBeGreaterThan(50);
    expect(await inkInWorld(page, -90, 0, -2, 50)).toBe(0);

    await page.evaluate(() => (document.getElementById("app") as any).editItem("t"));
    await expect(editors(page)).toHaveAttribute("dir", "auto");
  });
});

test.describe("shapes and strokes", () => {
  test("a shape smaller than its stroke shows as a block inside its box", async ({
    page,
  }) => {
    await page.evaluate(
      () => ((document.getElementById("app") as any).dottedBackground = false)
    );
    await importItems(page, [
      { id: "r", type: "rect", data: { x1: 0, y1: 0, x2: 4, y2: 4, options: { strokeWidth: 30, roughness: 0 } } },
      { id: "c", type: "circle", data: { x: 100, y: 2, diameter: 6, options: { strokeWidth: 30, roughness: 0 } } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).setZoom(4));
    // Ink fills the box…
    expect(await alphaAtWorld(page, 2, 2)).toBeGreaterThan(200);
    expect(await alphaAtWorld(page, 0.5, 0.5)).toBeGreaterThan(0);
    expect(await alphaAtWorld(page, 100, 2)).toBeGreaterThan(200);
    // …and none is outside it.
    expect(await inkInWorld(page, -20, -20, 24, -1)).toBe(0);
    expect(await inkInWorld(page, -20, 5, 24, 24)).toBe(0);
    expect(await inkInWorld(page, -20, -1, -1, 5)).toBe(0);
    expect(await inkInWorld(page, 5, -1, 24, 5)).toBe(0);
    expect(await inkInWorld(page, 80, -20, 120, -2)).toBe(0);
    expect(await inkInWorld(page, 80, 6, 120, 24)).toBe(0);

    // Picked where it shows.
    await setTool(page, "pointer");
    const p = await worldToClient(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    expect(await selectedId(page)).toBe("r");
    const q = await worldToClient(page, 100, 2);
    await page.mouse.click(q.x, q.y);
    expect(await selectedId(page)).toBe("c");
  });

  test("a stroke's box holds all of its ink", async ({ page }) => {
    // No size: perfect-freehand draws it 16 wide; constant width.
    await importItems(page, [
      { id: "p", type: "pen", data: { path: [{ x: 0, y: -100 }, { x: 0, y: 0 }, { x: 0, y: 100 }], options: { color: "#000000", thinning: 0 } } },
    ]);
    const box = await page.evaluate(() =>
      (document.getElementById("app") as any).getItemById("p").getBounds()
    );
    expect(box.x).toBeLessThanOrEqual(-8);
    expect(box.x + box.width).toBeGreaterThanOrEqual(8);

    // Moved so only its ink, not its points, is in the view: still drawn.
    const right = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const { width, height } = app.getViewSize();
      return app.getCoordsContext().getVisibleWorldRect(width, height);
    });
    const x = right.x + right.width + 4;
    await page.evaluate((px) => {
      const app = document.getElementById("app") as any;
      app.partialItemUpdateById("p", {
        path: [{ x: px, y: -100 }, { x: px, y: 0 }, { x: px, y: 100 }],
      });
    }, x);
    expect(await alphaAtWorld(page, right.x + right.width - 2, 0)).toBeGreaterThan(0);
  });

  test("a drag back to where it started draws nothing", async ({ page }) => {
    await setTool(page, "rect");
    const a = await worldToClient(page, 0, 0);
    const b = await worldToClient(page, 150, 100);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.move(a.x, a.y, { steps: 4 });
    await page.mouse.up();
    expect(await itemCount(page)).toBe(0);
    expect(
      await page.evaluate(() => (document.getElementById("app") as any).getCurrentTool())
    ).toBe("rect");
  });

  test("the barbs of a thick arrow can be picked", async ({ page }) => {
    await importItems(page, [
      { id: "a", type: "arrow", data: { x1: 0, y1: 0, x2: 200, y2: 0, options: { strokeWidth: 20 } } },
    ]);
    await setTool(page, "pointer");
    // Near the tip of a barb (52 long, at 180° / 7 from the shaft), too far
    // from the shaft to pick it.
    const angle = Math.PI / 7;
    const p = await worldToClient(
      page,
      200 - 45 * Math.cos(angle),
      -45 * Math.sin(angle)
    );
    await page.mouse.click(p.x, p.y);
    expect(await selectedId(page)).toBe("a");
  });
});

test.describe("sticky notes", () => {
  test("a colour the canvas cannot read leaves the default paper", async ({
    page,
  }) => {
    await importItems(page, [
      { id: "s", type: "sticky", data: { x1: 0, y1: 0, x2: 200, y2: 200, content: "", backgroundColor: "not-a-colour", fontSize: 16 } },
    ]);
    await nextFrames(page);
    const [r, g, b] = await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      const canvas = app.getCanvasElement() as HTMLCanvasElement;
      const ratio = app.getPixelRatio();
      const p = app.getCoordsContext().convertToCanvas(150, 150);
      return [
        ...canvas
          .getContext("2d")!
          .getImageData(Math.round(p.x * ratio), Math.round(p.y * ratio), 1, 1)
          .data,
      ];
    });
    expect(r + g + b).toBeGreaterThan(500);
  });

  test("the text turns light on a dark paper", async ({ page }) => {
    await importItems(page, [
      { id: "s", type: "sticky", data: { x1: 0, y1: 0, x2: 200, y2: 200, content: "Hi", backgroundColor: "#1e3a8a", fontSize: 16 } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).editItem("s"));
    await expect(editors(page)).toHaveCSS("color", "rgb(248, 250, 252)");
  });
});

test.describe("forced colours", () => {
  test("the drawings follow the system's dark background", async ({
    page,
  }) => {
    // A board pinned to the light theme, on a high-contrast dark system.
    await page.evaluate(() => document.getElementById("app")!.setAttribute("theme", "light"));
    await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
    test.skip(
      !(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)),
      "forced colours cannot be emulated here"
    );
    await expect
      .poll(() =>
        page.evaluate(() => (document.getElementById("app") as any).isDarkTheme())
      )
      .toBe(true);
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
    await expect
      .poll(() =>
        page.evaluate(() => (document.getElementById("app") as any).isDarkTheme())
      )
      .toBe(false);
  });
});

test.describe("exports", () => {
  test("the current view leaves out the selection and waits for pictures", async ({
    page,
  }) => {
    await importItems(page, [
      { id: "r", type: "rect", data: { x1: -100, y1: -100, x2: 100, y2: 100, options: { strokeWidth: 2, roughness: 0 } } },
    ]);
    await page.evaluate(() => (document.getElementById("app") as any).setSelectedItemId("r"));
    // A red picture, exported as soon as it is added.
    const red = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 20;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#ff0000";
      context.fillRect(0, 0, 20, 20);
      return canvas.toDataURL();
    });
    const at = (wx: number, wy: number) =>
      page.evaluate(
        ([x, y]) => {
          const app = document.getElementById("app") as any;
          const ratio = app.getPixelRatio();
          const p = app.getCoordsContext().convertToCanvas(x, y);
          return [Math.round(p.x * ratio), Math.round(p.y * ratio)] as [number, number];
        },
        [wx, wy]
      );
    // The selection's corner handle, outside the rectangle, and the picture.
    const points = [await at(108, 108), await at(250, 250)];
    const image = await captureExport(
      page,
      `(app.importItem({ id: "p", type: "picture", data: { x1: 240, y1: 240, x2: 260, y2: 260, src: ${JSON.stringify(red)} } }), app.downloadCurrentCanvasAsPng())`,
      points
    );
    expect(image).not.toBeNull();
    const [handle, picture] = image!.pixels;
    expect(handle).toEqual([255, 255, 255, 255]);
    expect(picture.slice(0, 3)).toEqual([255, 0, 0]);
  });

  test("a region without a finite size exports nothing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    for (const region of [
      "{ x: NaN, y: 0, width: 10, height: 10 }",
      "{ x: 0, y: 0, width: Infinity, height: 10 }",
      "{ x: 0, y: 0, width: 10, height: NaN }",
    ]) {
      expect(await captureExport(page, `app.downloadRegionAsPng(${region})`)).toBeNull();
    }
    expect(errors).toEqual([]);
  });

  test("the largest side stays within the limit, padding included", async ({
    page,
  }) => {
    await importItems(page, [
      { id: "r", type: "rect", data: { x1: 0, y1: 0, x2: 4000, y2: 100, options: { strokeWidth: 2 } } },
    ]);
    const image = await captureExport(page, "app.downloadFullViewAsPng()");
    expect(image!.width).toBeLessThanOrEqual(4096);
    expect(image!.width).toBeGreaterThan(4000);
  });

  test("a background colour that cannot be read gives a white one", async ({
    page,
  }) => {
    const image = await captureExport(
      page,
      'app.downloadCurrentCanvasAsPng({ backgroundColor: "not-a-colour" })',
      [[5, 5]]
    );
    expect(image!.pixels[0]).toEqual([255, 255, 255, 255]);
  });

  test("the dots keep the board's colour", async ({ page }) => {
    await page.evaluate(() => {
      const app = document.getElementById("app") as any;
      app.style.setProperty("--sw-dots", "#ff0000");
      app.dottedBackground = true;
    });
    // A region whose top-left corner is a dot of the grid (every 24 units).
    const image = await captureExport(
      page,
      "app.downloadRegionAsPng({ x: -12, y: -12, width: 24, height: 24 })",
      [[24, 24]]
    );
    const [r, g, b] = image!.pixels[0];
    expect(r).toBeGreaterThan(200);
    expect(g + b).toBeLessThan(200);
  });
});

test.describe("pictures", () => {
  const importPicture = (page: Page) =>
    page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 100;
      const app = document.getElementById("app") as any;
      app.importItems([
        { id: "p", type: "picture", data: { x1: 0, y1: 0, x2: 200, y2: 100, src: canvas.toDataURL() } },
      ]);
      app.setCurrentTool("pointer");
      app.setSelectedItemId("p");
      app.draw();
    });

  const dragCorner = async (page: Page, shift: boolean) => {
    const from = await worldToClient(page, 200, 100);
    const to = await worldToClient(page, 300, 110);
    if (shift) {
      await page.keyboard.down("Shift");
    }
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
    if (shift) {
      await page.keyboard.up("Shift");
    }
    return page.evaluate(
      () => (document.getElementById("app") as any).getItemById("p").getBounds()
    );
  };

  test("a corner drag keeps the proportions, unless Shift is held", async ({
    page,
  }) => {
    await importPicture(page);
    await nextFrames(page);
    const kept = await dragCorner(page, false);
    expect(kept.width / kept.height).toBeCloseTo(2, 1);
    expect(kept.width).toBeGreaterThan(250);

    await importPicture(page);
    await nextFrames(page);
    const free = await dragCorner(page, true);
    expect(free.width).toBeGreaterThan(250);
    expect(free.width / free.height).toBeGreaterThan(2.4);
  });

  test("a partial update can take the picture away", async ({ page }) => {
    await importPicture(page);
    const src = await page.evaluate(() => {
      const item = (document.getElementById("app") as any).getItemById("p");
      item.partialUpdate({ src: null });
      return item.export().data.src;
    });
    expect(src).toBeNull();
  });
});
