import type { Page } from "@playwright/test";
import {
  test,
  openApp,
  itemCount,
  itemTypes,
  setTool,
  expect,
} from "./helpers";

/** Run a function with the board, in the page. */
const app = <T, A = undefined>(
  page: Page,
  fn: (app: any, arg: A) => T,
  arg?: A
) =>
  page.evaluate(
    ([source, arg]) =>
      // eslint-disable-next-line no-new-func
      new Function("app", "arg", `return (${source})(app, arg);`)(
        document.getElementById("app"),
        arg
      ),
    [fn.toString(), arg] as const
  ) as Promise<T>;

const isInteracting = (page: Page) => app(page, (a) => a.isInteracting());
const zoom = (page: Page) =>
  app(page, (a) => a.getCoordsContext().getZoom() as number);
const menu = (page: Page) =>
  page.locator("simple-whiteboard").locator(".context-menu");

/** A point of the canvas (in its CSS pixels) on the page. */
const canvasToClient = (page: Page, x: number, y: number) =>
  app(
    page,
    (a, [x, y]: number[]) => {
      const canvas = a.getCanvasElement();
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (x * rect.width) / canvas.clientWidth,
        y: rect.top + (y * rect.height) / canvas.clientHeight,
      };
    },
    [x, y]
  );

/** A finger: its id and where it is on the canvas, in canvas CSS pixels. */
type Finger = [number, number, number];

/**
 * Fire touch events on the canvas: each step lists the fingers on the
 * canvas and which of them changed. `others` are fingers resting elsewhere
 * (on the toolbar), which only count in `touches`.
 */
const touch = (
  page: Page,
  steps: { type: string; down: Finger[]; changed: number[]; others?: number }[]
) =>
  app(
    page,
    (a, steps: any[]) => {
      const canvas = a.getCanvasElement() as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      const toolbar = a.shadowRoot.querySelector(".tools") as HTMLElement;
      const box = toolbar.getBoundingClientRect();
      const resting = new Touch({
        identifier: 99,
        target: toolbar,
        clientX: box.left + 5,
        clientY: box.top + 5,
      });
      // Kept across calls: a finger lifted in a later call is still known.
      const last: Map<number, Touch> = ((window as any).fingers ??= new Map());
      for (const { type, down, changed, others } of steps) {
        const list = down.map(([id, x, y]: number[]) => {
          const t = new Touch({
            identifier: id,
            target: canvas,
            clientX: rect.left + (x * rect.width) / canvas.clientWidth,
            clientY: rect.top + (y * rect.height) / canvas.clientHeight,
          });
          last.set(id, t);
          return t;
        });
        canvas.dispatchEvent(
          new TouchEvent(type, {
            touches: others ? [...list, resting] : list,
            targetTouches: list,
            changedTouches: changed.map((id: number) => last.get(id)!),
            bubbles: true,
            cancelable: true,
          })
        );
      }
    },
    steps
  );

/** A one-finger tap at a point of the canvas. */
const tap = (x: number, y: number) => [
  { type: "touchstart", down: [[0, x, y]] as Finger[], changed: [0] },
  { type: "touchend", down: [] as Finger[], changed: [0] },
];

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test.describe("a tool picked during a drag", () => {
  test("lets the tool that started it finish it", async ({ page }) => {
    await setTool(page, "rect");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 80, { steps: 4 });
    await setTool(page, "pen");
    // Ended as it was, before the release.
    expect(await isInteracting(page)).toBe(false);
    await page.mouse.move(a.x + 200, a.y + 160, { steps: 4 });
    await page.mouse.up();
    expect(await itemTypes(page)).toEqual(["rect"]);
    expect(await app(page, (a) => a.getCurrentTool())).toBe("pen");
    const box = await app(page, (a) => a.getItems()[0].getBoundingBox());
    expect(box.width).toBeCloseTo(100, 0);
    expect(box.height).toBeCloseTo(80, 0);
  });

  test("a right-click during a drag does nothing", async ({ page }) => {
    await setTool(page, "rect");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 80, { steps: 4 });
    await page.mouse.down({ button: "right" });
    await page.mouse.up({ button: "right" });
    await expect(menu(page)).toHaveCount(0);
    await page.mouse.move(a.x + 150, a.y + 120, { steps: 4 });
    await page.mouse.up();
    const box = await app(page, (a) => a.getItems()[0].getBoundingBox());
    expect(box.width).toBeCloseTo(150, 0);
  });

  test("on a Mac, Ctrl+click opens the menu without drawing", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "platform", {
        get: () => "MacIntel",
      })
    );
    await openApp(page);
    await setTool(page, "rect");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.keyboard.down("Control");
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up("Control");
    expect(await itemCount(page)).toBe(0);
    expect(await isInteracting(page)).toBe(false);
  });
});

test.describe("a drag never stays stuck", () => {
  test("when the middle button is pressed during it", async ({ page }) => {
    // On Linux, a middle-button release pastes the primary selection, which
    // a test before may have filled: that paste is not what this checks.
    await page.evaluate(() =>
      window.addEventListener("paste", (e) => e.stopImmediatePropagation(), {
        capture: true,
      })
    );
    await setTool(page, "pen");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 50, { steps: 4 });
    await page.mouse.down({ button: "middle" });
    await page.mouse.up();
    expect(await isInteracting(page)).toBe(false);
    await page.mouse.up({ button: "middle" });
    expect(await itemTypes(page)).toEqual(["pen"]);
  });

  test("when its release happens out of sight", async ({ page }) => {
    await setTool(page, "pen");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 50, { steps: 4 });
    // The next move comes with no button held.
    await app(page, (a) =>
      a
        .getCanvasElement()
        .dispatchEvent(
          new MouseEvent("mousemove", { buttons: 0, bubbles: true })
        )
    );
    expect(await isInteracting(page)).toBe(false);
    expect(await itemTypes(page)).toEqual(["pen"]);
  });

  test("Escape takes it back", async ({ page }) => {
    await setTool(page, "pen");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 50, { steps: 4 });
    await page.keyboard.press("Escape");
    expect(await isInteracting(page)).toBe(false);
    await page.mouse.move(a.x + 200, a.y + 50, { steps: 4 });
    await page.mouse.up();
    expect(await itemCount(page)).toBe(0);
    expect(await app(page, (a) => a.canUndo())).toBe(false);
  });
});

test.describe("zoom", () => {
  test("Ctrl+wheel with no vertical scroll does not zoom", async ({ page }) => {
    await app(page, (a) =>
      a.getCanvasElement().dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: 30,
          deltaY: 0,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      )
    );
    expect(await zoom(page)).toBe(1);
  });

  test("a zoom that is not a number is ignored", async ({ page }) => {
    const after = await app(page, (a) => {
      a.setZoom(NaN);
      a.setZoom(Infinity);
      a.setZoomAtPoint(2);
      a.setZoomAtPoint(2, NaN, 0);
      return {
        ...a.getCoordsContext().getCoords(),
        zoom: a.getCoordsContext().getZoom(),
      };
    });
    expect(after.zoom).toBe(1);
    expect(Number.isFinite(after.x) && Number.isFinite(after.y)).toBe(true);
  });
});

test.describe("touch", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "touch events are built in Chromium only"
  );

  test("a finger resting on the toolbar is not a pinch", async ({ page }) => {
    await setTool(page, "pen");
    await touch(page, [
      { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
      { type: "touchmove", down: [[0, 350, 320]], changed: [0], others: 1 },
      { type: "touchmove", down: [[0, 400, 340]], changed: [0], others: 1 },
      { type: "touchend", down: [], changed: [0], others: 1 },
    ]);
    expect(await zoom(page)).toBe(1);
    expect(await isInteracting(page)).toBe(false);
    expect(await itemTypes(page)).toEqual(["pen"]);
  });

  test("two fingers on the same point keep the zoom a number", async ({
    page,
  }) => {
    await setTool(page, "move");
    await touch(page, [
      {
        type: "touchstart",
        down: [
          [0, 300, 300],
          [1, 300, 300],
        ],
        changed: [0, 1],
      },
      {
        type: "touchmove",
        down: [
          [0, 280, 300],
          [1, 320, 300],
        ],
        changed: [0, 1],
      },
      {
        type: "touchmove",
        down: [
          [0, 260, 300],
          [1, 340, 300],
        ],
        changed: [0, 1],
      },
      { type: "touchend", down: [], changed: [0, 1] },
    ]);
    const z = await zoom(page);
    expect(Number.isFinite(z)).toBe(true);
    // The second move spreads the fingers from 40 to 80 pixels.
    expect(z).toBeCloseTo(2, 5);
  });

  test("a finger draws where it is under a CSS transform", async ({ page }) => {
    const before = await app(page, (a) => a.getClearViewRect());
    await app(page, (a) => {
      a.style.transformOrigin = "0 0";
      a.style.transform = "scale(0.5)";
    });
    // The panels are where they were, in the board's own pixels.
    const after = await app(page, (a) => a.getClearViewRect());
    for (const side of ["left", "top", "right", "bottom"] as const) {
      expect(after[side]).toBeCloseTo(before[side], 0);
    }
    await setTool(page, "rect");
    await touch(page, [
      { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
      { type: "touchmove", down: [[0, 400, 380]], changed: [0] },
      { type: "touchend", down: [], changed: [0] },
    ]);
    const { box, from } = await app(page, (a) => ({
      box: a.getItems()[0].getBoundingBox(),
      from: a.getCoordsContext().convertFromCanvas(300, 300),
    }));
    expect(box.x).toBeCloseTo(from.x, 0);
    expect(box.y).toBeCloseTo(from.y, 0);
    expect(box.width).toBeCloseTo(100, 0);
    expect(box.height).toBeCloseTo(80, 0);
  });

  test("a tap gives the board the focus", async ({ page }) => {
    await page
      .locator("simple-whiteboard")
      .locator(".tools button")
      .first()
      .focus();
    await touch(page, tap(300, 300));
    expect(
      await app(
        page,
        (a) => a.shadowRoot.activeElement === a.getCanvasElement()
      )
    ).toBe(true);
  });

  test("a finger drags an item it was not on before", async ({ page }) => {
    await app(page, (a) => {
      const at = a.getCoordsContext().convertFromCanvas(300, 300);
      a.importItems([
        {
          id: "r",
          type: "rect",
          data: {
            x1: at.x - 40,
            y1: at.y - 40,
            x2: at.x + 40,
            y2: at.y + 40,
            options: {},
          },
        },
      ]);
      a.setCurrentTool("pointer");
    });
    const x1 = () =>
      app(page, (a) => a.getItems()[0].getBoundingBox().x as number);
    const start = await x1();
    await touch(page, [
      { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
      { type: "touchmove", down: [[0, 330, 300]], changed: [0] },
      { type: "touchmove", down: [[0, 360, 300]], changed: [0] },
      { type: "touchend", down: [], changed: [0] },
    ]);
    expect((await x1()) - start).toBeCloseTo(60, 0);
  });

  test.describe("a long press", () => {
    test.beforeEach(async ({ page }) => {
      await page.clock.install();
      await openApp(page);
    });

    for (const tool of ["pointer", "move"]) {
      test(`with the ${tool} tool, opens the context menu under the finger`, async ({
        page,
      }) => {
        await setTool(page, tool);
        await touch(page, [
          { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
        ]);
        await page.clock.fastForward(600);
        await expect(menu(page)).toBeVisible();
        const box = await menu(page).boundingBox();
        const at = await canvasToClient(page, 300, 300);
        expect(Math.abs(box!.x - at.x)).toBeLessThan(5);
        await touch(page, [{ type: "touchend", down: [], changed: [0] }]);
        await expect(menu(page)).toBeVisible();
        expect(await isInteracting(page)).toBe(false);
      });
    }

    test("with the pen, a finger held still leaves a dot, and no menu", async ({
      page,
    }) => {
      await setTool(page, "pen");
      await touch(page, [
        { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
      ]);
      await page.clock.fastForward(600);
      await touch(page, [{ type: "touchend", down: [], changed: [0] }]);
      await expect(menu(page)).toHaveCount(0);
      expect(await itemTypes(page)).toEqual(["pen"]);
    });

    for (const [name, steps] of [
      [
        "a finger that moves",
        [
          { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
          { type: "touchmove", down: [[0, 330, 300]], changed: [0] },
        ],
      ],
      [
        "a finger lifted early",
        [
          { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
          { type: "touchend", down: [], changed: [0] },
        ],
      ],
      [
        "a second finger",
        [
          { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
          {
            type: "touchstart",
            down: [
              [0, 300, 300],
              [1, 400, 300],
            ],
            changed: [1],
          },
        ],
      ],
    ] as const) {
      test(`not with ${name}`, async ({ page }) => {
        await setTool(page, "pointer");
        await touch(page, steps as any);
        await page.clock.fastForward(600);
        await expect(menu(page)).toHaveCount(0);
      });
    }
  });

  test.describe("a double tap", () => {
    const TEXT = {
      id: "t",
      type: "text",
      data: {
        x: 0,
        y: 0,
        content: "Hello",
        options: { fontSize: 32, fontFamily: "sans-serif", color: "#000000" },
      },
    };

    const textCenter = (page: Page) =>
      app(
        page,
        (a, item: any) => {
          a.importItems([item]);
          a.setCurrentTool("pointer");
          const box = a.getItems()[0].getBoundingBox();
          return a
            .getCoordsContext()
            .convertToCanvas(box.x + box.width / 2, box.y + box.height / 2);
        },
        TEXT
      );

    test("on a text edits it", async ({ page }) => {
      const at = await textCenter(page);
      await touch(page, [...tap(at.x, at.y), ...tap(at.x + 3, at.y + 2)]);
      await expect(
        page.locator("#simple-whiteboard-text-tool-edit-zone")
      ).toBeFocused();
    });

    test("not with taps far apart in time", async ({ page }) => {
      await page.clock.install();
      await openApp(page);
      const at = await textCenter(page);
      await touch(page, tap(at.x, at.y));
      await page.clock.fastForward(400);
      await touch(page, tap(at.x, at.y));
      // The editor is only made when editing starts.
      await expect(
        page.locator("#simple-whiteboard-text-tool-edit-zone")
      ).toHaveCount(0);
    });
  });

  test("a pinch while picking an area to export pans, and exports nothing", async ({
    page,
  }) => {
    let downloads = 0;
    page.on("download", () => downloads++);
    await app(page, (a) => a.startAreaExport());
    await touch(page, [
      { type: "touchstart", down: [[0, 300, 300]], changed: [0] },
      {
        type: "touchstart",
        down: [
          [0, 300, 300],
          [1, 400, 300],
        ],
        changed: [1],
      },
      {
        type: "touchmove",
        down: [
          [0, 250, 300],
          [1, 450, 300],
        ],
        changed: [0, 1],
      },
      { type: "touchend", down: [[1, 450, 300]], changed: [0] },
      { type: "touchend", down: [], changed: [1] },
    ]);
    expect(await zoom(page)).toBeCloseTo(2, 5);
    // Still picking an area.
    expect(await app(page, (a) => a.getCursor())).toBe("crosshair");
    // One finger then picks it.
    const download = page.waitForEvent("download");
    await touch(page, [
      { type: "touchstart", down: [[0, 200, 200]], changed: [0] },
      { type: "touchmove", down: [[0, 400, 400]], changed: [0] },
      { type: "touchend", down: [], changed: [0] },
    ]);
    await download;
    expect(downloads).toBe(1);
  });
});

test.describe("keyboard", () => {
  const rects = [
    {
      id: "a",
      type: "rect",
      data: { x1: -200, y1: -50, x2: -100, y2: 50, options: {} },
    },
    {
      id: "b",
      type: "rect",
      data: { x1: 0, y1: -50, x2: 100, y2: 50, options: {} },
    },
  ];

  test("shortcuts work from a slider of the options panel", async ({
    page,
  }) => {
    await setTool(page, "pen");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 50, { steps: 4 });
    await page.mouse.up();
    await setTool(page, "pen");
    const slider = page
      .locator("simple-whiteboard")
      .locator('.tools-options input[type="range"]')
      .first();
    await slider.focus();
    const value = await slider.inputValue();
    // The arrows stay the slider's.
    await page.keyboard.press("ArrowRight");
    expect(await slider.inputValue()).not.toBe(value);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => itemCount(page)).toBe(0);
  });

  const press = (page: Page, init: KeyboardEventInit) =>
    app(
      page,
      (a, init: KeyboardEventInit) => {
        const canvas = a.getCanvasElement();
        canvas.focus();
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", {
            ...init,
            bubbles: true,
            composed: true,
            cancelable: true,
          })
        );
      },
      init
    );

  test("Ctrl+Z undoes on a layout without Latin letters", async ({ page }) => {
    await app(page, (a, items: any) => a.importItems(items), rects);
    await app(page, (a) => a.removeItemById("a", true));
    expect(await itemCount(page)).toBe(1);
    await press(page, { key: "я", code: "KeyZ", ctrlKey: true });
    await expect.poll(() => itemCount(page)).toBe(2);
  });

  test("AltGr types brackets that arrange, and letters that do not undo", async ({
    page,
  }) => {
    await app(
      page,
      (a, items: any) => {
        a.importItems([
          ...items,
          {
            id: "c",
            type: "rect",
            data: { x1: 200, y1: 0, x2: 300, y2: 50, options: {} },
          },
        ]);
        a.setCurrentTool("pointer");
        // Something to undo.
        a.removeItemById("c", true);
        a.setSelectedItemIds(["b"]);
      },
      rects
    );
    const order = () =>
      app(page, (a) =>
        a
          .getItems()
          .map((item: any) => item.getId())
          .join()
      );
    // AltGr+ż (Polish) is Ctrl+Alt with the Z key: a letter, not an undo.
    await press(page, { key: "ż", code: "KeyZ", ctrlKey: true, altKey: true });
    expect(await itemCount(page)).toBe(2);
    // AltGr+8 types "[" on a German layout.
    await press(page, {
      key: "[",
      code: "Digit8",
      ctrlKey: true,
      altKey: true,
    });
    await expect.poll(order).toBe("b,a");
  });

  test("the menu key's own event keeps the selection", async ({ page }) => {
    await app(
      page,
      (a, items: any) => {
        a.importItems(items);
        a.setCurrentTool("pointer");
        a.setSelectedItemIds(["b"]);
      },
      rects
    );
    // The key opens the menu; on Windows, its own event follows, with no
    // pointer position.
    await press(page, { key: "ContextMenu", code: "ContextMenu" });
    await expect(menu(page)).toBeVisible();
    await app(page, (a) =>
      a.getCanvasElement().dispatchEvent(
        new MouseEvent("contextmenu", {
          button: 0,
          buttons: 0,
          bubbles: true,
          cancelable: true,
        })
      )
    );
    await expect(menu(page)).toBeVisible();
    expect(await app(page, (a) => a.getSelectedItemIds())).toEqual(["b"]);
  });
});

test.describe("export selected area", () => {
  test("picking a tool leaves it", async ({ page }) => {
    let downloads = 0;
    page.on("download", () => downloads++);
    await app(page, (a) => a.startAreaExport());
    await setTool(page, "rect");
    const a = await canvasToClient(page, 300, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 100, a.y + 80, { steps: 4 });
    await page.mouse.up();
    expect(await itemTypes(page)).toEqual(["rect"]);
    expect(downloads).toBe(0);
  });

  test("gives the tool its cursor back", async ({ page }) => {
    await setTool(page, "move");
    const cursors = await app(page, (a) => {
      const before = a.getCursor();
      a.startAreaExport();
      a.cancelAreaExport();
      return [before, a.getCursor()];
    });
    expect(cursors).toEqual(["grab", "grab"]);
  });
});

test.describe("the eraser circle", () => {
  /** Whether the eraser's tint shows at a point of the canvas. */
  const tinted = (page: Page, x: number, y: number) =>
    app(
      page,
      async (a, [x, y]: number[]) => {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const canvas = a.getCanvasElement() as HTMLCanvasElement;
        const scale = canvas.width / canvas.clientWidth;
        const ctx = canvas.getContext("2d")!;
        const pixel = (px: number, py: number) =>
          [
            ...ctx.getImageData(
              Math.round(px * scale),
              Math.round(py * scale),
              1,
              1
            ).data,
          ].join();
        // Compared with a corner of the board, far from the circle.
        return pixel(x, y) !== pixel(5, canvas.clientHeight - 5);
      },
      [x, y]
    );

  test.beforeEach(async ({ page }) => {
    await app(page, (a) => {
      a.dottedBackground = false;
    });
    await setTool(page, "eraser");
    const at = await canvasToClient(page, 400, 300);
    await page.mouse.move(at.x, at.y);
    await expect.poll(() => tinted(page, 400, 300)).toBe(true);
  });

  test("stays under the pointer when the wheel pans the view", async ({
    page,
  }) => {
    await page.mouse.wheel(0, 120);
    await expect
      .poll(() => app(page, (a) => a.getCoordsContext().getCoords().y))
      .not.toBe(0);
    expect(await tinted(page, 400, 300)).toBe(true);
  });

  test("goes when the pointer leaves the board", async ({ page }) => {
    const toolbar = await page
      .locator("simple-whiteboard")
      .locator(".tools")
      .boundingBox();
    await page.mouse.move(toolbar!.x + 5, toolbar!.y + toolbar!.height / 2);
    await expect.poll(() => tinted(page, 400, 300)).toBe(false);
  });
});

test.describe("dropping on the board", () => {
  const drop = (page: Page, kind: "picture" | "text", x: number, y: number) =>
    app(
      page,
      async (a, [kind, x, y]: any[]) => {
        const data = new DataTransfer();
        if (kind === "picture") {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 40;
          canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
          const blob: Blob = await new Promise((r) =>
            canvas.toBlob((b) => r(b!))
          );
          data.items.add(new File([blob], "red.png", { type: "image/png" }));
        } else {
          data.setData("text/plain", "Dropped");
        }
        const target = a.getCanvasElement();
        const rect = target.getBoundingClientRect();
        const init = {
          dataTransfer: data,
          clientX: rect.left + x,
          clientY: rect.top + y,
          bubbles: true,
          composed: true,
          cancelable: true,
        };
        const over = new DragEvent("dragover", init);
        target.dispatchEvent(over);
        const dropped = new DragEvent("drop", init);
        target.dispatchEvent(dropped);
        return [over.defaultPrevented, dropped.defaultPrevented];
      },
      [kind, x, y]
    );

  test("a picture is added where it is dropped", async ({ page }) => {
    expect(await drop(page, "picture", 400, 300)).toEqual([true, true]);
    await expect.poll(() => itemTypes(page)).toEqual(["picture"]);
    const { box, at } = await app(page, (a) => ({
      box: a.getItems()[0].getBoundingBox(),
      at: a.getCoordsContext().convertFromCanvas(400, 300),
    }));
    expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThan(5);
    expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThan(5);
  });

  test("dragged text is left to the browser", async ({ page }) => {
    expect(await drop(page, "text", 400, 300)).toEqual([false, false]);
    expect(await itemCount(page)).toBe(0);
  });
});
