import { readFileSync } from "node:fs";
import {
  test,
  openApp,
  setTool,
  itemCount,
  selectedId,
  readPng,
  expect,
} from "./helpers";
import type { Page } from "@playwright/test";

/** Draw a solid-colour image in the page and return its encoded bytes. */
async function makeImage(
  page: Page,
  width: number,
  height: number,
  type = "image/png",
  color = "#ff0000"
): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h, t, c]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w as number;
      canvas.height = h as number;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = c as string;
      ctx.fillRect(0, 0, w as number, h as number);
      return canvas.toDataURL(t as string).split(",")[1];
    },
    [width, height, type, color]
  );
  return Buffer.from(base64, "base64");
}

/** Pick a file in the picture tool's file input. */
async function pickFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer }
): Promise<void> {
  await setTool(page, "picture");
  await page.locator("simple-whiteboard").locator("#picture-src").setInputFiles(file);
}

/** The first item's exported data. */
const firstItem = (page: Page) =>
  page.evaluate(() => (document.getElementById("app") as any).exportItems()[0]);

/** The loading status of the picture with the given id. */
const statusOf = (page: Page, id: string) =>
  page.evaluate(
    (itemId) => (document.getElementById("app") as any).getItemById(itemId).status,
    id
  );

/** Import a picture item through the public API and return its id. */
const importPicture = (
  page: Page,
  src: string,
  box = { x1: -60, y1: -40, x2: 60, y2: 40 }
) =>
  page.evaluate(
    ([s, b]) => {
      const app = document.getElementById("app") as any;
      const item = app.importItem({ type: "picture", id: "pic", data: { ...b, src: s } });
      return item.getId() as string;
    },
    [src, box] as const
  );

/** Whether the first item shows entirely clear of the panels. */
const clearOfPanels = (page: Page) =>
  page.evaluate(() => {
    const app = document.getElementById("app") as any;
    const box = app.getItems()[0].getBounds();
    const coords = app.getCoordsContext();
    const from = coords.convertToCanvas(box.x, box.y);
    const to = coords.convertToCanvas(box.x + box.width, box.y + box.height);
    const area = app.getClearViewRect();
    return (
      from.x >= area.left - 1 &&
      from.y >= area.top - 1 &&
      to.x <= area.right + 1 &&
      to.y <= area.bottom + 1
    );
  });

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test.describe("inserting a picture", () => {
  test("adds one picture, centred clear of the panels, as a single undo step", async ({
    page,
  }) => {
    await pickFile(page, {
      name: "red.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 400, 300),
    });
    await expect.poll(() => itemCount(page)).toBe(1);

    const item = await firstItem(page);
    expect(item.type).toBe("picture");
    expect(item.data.src).toMatch(/^data:image\/png;base64,/);
    // In the part of the view the panels leave clear.
    await expect.poll(() => clearOfPanels(page)).toBe(true);
    // Its aspect ratio is kept.
    const ratio = (item.data.x2 - item.data.x1) / (item.data.y2 - item.data.y1);
    expect(ratio).toBeCloseTo(4 / 3, 2);
    expect(await selectedId(page)).toBe(item.id);

    // A single undo removes it: there is no empty placeholder step left behind.
    await page.evaluate(() => (document.getElementById("app") as any).undo());
    expect(await itemCount(page)).toBe(0);
  });

  test("a large picture lands clear of the panels", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 600 });
    await expect
      .poll(() =>
        page.evaluate(() => (document.getElementById("app") as any).getViewSize().width)
      )
      .toBe(900);
    await pickFile(page, {
      name: "wide.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 1200, 900),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    await expect.poll(() => clearOfPanels(page)).toBe(true);
  });

  test("a tiny picture is shown large enough to be seen", async ({ page }) => {
    await pickFile(page, {
      name: "dot.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 2, 1),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    const { data } = await firstItem(page);
    expect(data.x2 - data.x1).toBeCloseTo(64, 5);
    expect(data.y2 - data.y1).toBeCloseTo(32, 5);
  });

  test("an image/jpg file stays a JPEG", async ({ page }) => {
    await pickFile(page, {
      name: "photo.jpg",
      mimeType: "image/jpg",
      buffer: await makeImage(page, 40, 30, "image/jpeg"),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    expect((await firstItem(page)).data.src).toMatch(/^data:image\/jpeg;base64,/);
  });

  test("a file that is not an image adds nothing", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await pickFile(page, {
      name: "notes.png",
      mimeType: "image/png",
      buffer: Buffer.from("definitely not a picture"),
    });
    await expect.poll(() => errors.length).toBeGreaterThan(0);
    expect(await itemCount(page)).toBe(0);
    // The input is emptied, so picking the same (fixed) file again still fires
    // `change`: browsers only fire it when the value changes.
    await expect(
      page.locator("simple-whiteboard").locator("#picture-src")
    ).toHaveValue("");
  });

  test("JPEG photos stay JPEG", async ({ page }) => {
    await pickFile(page, {
      name: "photo.jpg",
      mimeType: "image/jpeg",
      buffer: await makeImage(page, 200, 100, "image/jpeg"),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    expect((await firstItem(page)).data.src).toMatch(/^data:image\/jpeg;base64,/);
  });

  test("large images are scaled to fit both size limits", async ({ page }) => {
    await page.evaluate(() => {
      const tool = (document.getElementById("app") as any).getToolInstance("picture");
      tool.setMaxWidth(100);
      tool.setMaxHeight(40);
    });
    // Landscape, but the height limit is the one that binds.
    await pickFile(page, {
      name: "wide.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 300, 200),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    const size = await page.evaluate(async () => {
      const app = document.getElementById("app") as any;
      const img = new Image();
      img.src = app.exportItems()[0].data.src;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    });
    expect(size.width).toBeLessThanOrEqual(100);
    expect(size.height).toBeLessThanOrEqual(40);
  });

  test("the element's maxWidth and maxHeight properties cap the size", async ({
    page,
  }) => {
    await page.evaluate(async () => {
      const element = document.querySelector(
        "simple-whiteboard--tool-picture"
      ) as any;
      element.maxWidth = 150;
      element.maxHeight = 50;
      await element.updateComplete;
    });
    await pickFile(page, {
      name: "wide.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 300, 200),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    const { width, height } = await readPng(
      page,
      Buffer.from((await firstItem(page)).data.src.split(",")[1], "base64")
    );
    // The height binds: 300 × 200 scaled by 1/4, keeping its proportions.
    expect({ width, height }).toEqual({ width: 75, height: 50 });
  });
});

test.describe("loading pictures", () => {
  test("a picture outside the view is in the export", async ({ page }) => {
    const red = (await makeImage(page, 40, 40)).toString("base64");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.evaluate((b64) => {
        const app = document.getElementById("app") as any;
        // Far outside the viewport, so it is never drawn on screen first.
        app.importItem({
          type: "picture",
          id: "far",
          data: { x1: 5000, y1: 5000, x2: 5040, y2: 5040, src: `data:image/png;base64,${b64}` },
        });
        app.downloadRegionAsPng({ x: 5000, y: 5000, width: 40, height: 40 });
      }, red),
    ]);

    const { pixels } = await readPng(
      page,
      readFileSync(await download.path()),
      [[0.5, 0.5]]
    );
    const centre = pixels[0];
    // Red, not the white background.
    expect(centre[0]).toBeGreaterThan(200);
    expect(centre[1]).toBeLessThan(60);
    expect(centre[2]).toBeLessThan(60);
  });

  test("remote pictures are never requested", async ({ page }) => {
    // Every request the page makes from here on, whatever its host.
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.route("https://pictures.example.test/**", (route) =>
      route.fulfill({ status: 404, body: "" })
    );

    for (const src of [
      "https://pictures.example.test/cat.png",
      "/uploads/cat.png",
    ]) {
      const id = await importPicture(page, src);
      expect(await statusOf(page, id)).toBe("error");
    }
    await page.evaluate(() => (document.getElementById("app") as any).draw());
    await page.waitForTimeout(200);
    expect(requests).toEqual([]);
  });

  test("a picture that fails to load is decoded once, not every frame", async ({
    page,
  }) => {
    // Count the images the board creates.
    await page.evaluate(() => {
      const Original = window.Image;
      (window as any).__images = 0;
      (window as any).Image = class extends Original {
        constructor(...args: any[]) {
          super(...(args as []));
          (window as any).__images++;
        }
      };
    });

    // A PNG whose size can be read, but which cannot be decoded.
    const header = [
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
      0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
    ];
    const broken = Buffer.from([...header, 1, 2, 3]).toString("base64");
    const id = await importPicture(page, `data:image/png;base64,${broken}`);
    await expect.poll(() => statusOf(page, id)).toBe("error");
    // Several more frames: the broken picture is drawn as a placeholder only.
    await page.evaluate(async () => {
      const app = document.getElementById("app") as any;
      for (let i = 0; i < 5; i++) {
        app.draw();
        await new Promise((r) => requestAnimationFrame(r));
      }
    });
    expect(await page.evaluate(() => (window as any).__images)).toBe(1);
  });

  test("sources that are not image URLs are never loaded", async ({ page }) => {
    for (const src of [
      "javascript:alert(document.domain)",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      const id = await importPicture(page, src);
      expect(await statusOf(page, id)).toBe("error");
      await page.evaluate(() => (document.getElementById("app") as any).clear());
    }
  });
});

test.describe("announcements and focus", () => {
  const liveText = async (page: Page) =>
    (
      await page.locator("simple-whiteboard").locator('[role="status"]').textContent()
    )?.trim();

  test("an inserted picture is announced and the canvas takes the focus", async ({
    page,
  }) => {
    // As after a click on the file field, which the tool then replaces.
    await setTool(page, "picture");
    await page.locator("simple-whiteboard").locator("#picture-src").focus();
    await pickFile(page, {
      name: "red.png",
      mimeType: "image/png",
      buffer: await makeImage(page, 40, 30),
    });
    await expect.poll(() => itemCount(page)).toBe(1);
    await expect.poll(() => liveText(page)).toBe("Picture added");
    const focused = await page.evaluate(
      () => (document.getElementById("app") as any).shadowRoot.activeElement?.tagName
    );
    expect(focused).toBe("CANVAS");
  });

  test("a file that cannot be decoded is announced", async ({ page }) => {
    await pickFile(page, {
      name: "notes.png",
      mimeType: "image/png",
      buffer: Buffer.from("definitely not a picture"),
    });
    await expect.poll(() => liveText(page)).toBe("The picture could not be added");
    expect(await itemCount(page)).toBe(0);
  });

  test("a picture too large to decode safely is refused", async ({ page }) => {
    // A real PNG of 1 × 1, whose header claims 30,000 × 30,000 pixels.
    const png = await makeImage(page, 1, 1);
    png.writeUInt32BE(30000, 16);
    png.writeUInt32BE(30000, 20);
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await pickFile(page, { name: "huge.png", mimeType: "image/png", buffer: png });
    await expect.poll(() => liveText(page)).toBe("The picture could not be added");
    expect(await itemCount(page)).toBe(0);
  });
});
