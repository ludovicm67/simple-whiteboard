import { test } from "@playwright/test";
import { openApp, drawShape, expect } from "./helpers";
import type { Page } from "@playwright/test";

/** The exported items of a board, to compare two boards. */
const exported = (page: Page, id: string) =>
  page.evaluate(
    (boardId) => (document.getElementById(boardId) as any).exportItems(),
    id
  );

test("the collaboration recipe on the API page keeps two boards in sync", async ({
  page,
}) => {
  // The snippet exactly as the API page shows it (and copies it).
  await page.goto("/api.html");
  const recipe = await page.locator("#code-collab").textContent();
  expect(recipe).toContain("BroadcastChannel");

  // Two boards on one page, each running the recipe with its own channel
  // object: a channel object never receives its own messages, the other does.
  await openApp(page);
  await page.evaluate(() => {
    const second = document.createElement("simple-whiteboard");
    second.id = "second";
    second.style.cssText = "display: block; height: 300px";
    second.innerHTML =
      '<simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>';
    document.body.append(second);
  });
  await page.waitForFunction(
    () =>
      (document.getElementById("second") as any)?.shadowRoot?.querySelectorAll(
        ".tools button"
      ).length === 12
  );
  await page.evaluate((code) => {
    for (const id of ["app", "second"]) {
      // Its `document.querySelector("simple-whiteboard")` finds this board.
      const board = document.getElementById(id);
      new Function("document", code!)({ querySelector: () => board });
    }
  }, recipe);

  const inSync = async () => {
    const expected = await exported(page, "app");
    await expect.poll(() => exported(page, "second")).toEqual(expected);
  };

  // add (and the partial updates while dragging)
  await drawShape(page, "rect", -200, -60, -80, 40);
  await drawShape(page, "arrow", 40, 80, 200, -40);
  await inSync();
  const [rectId] = await page.evaluate(() =>
    (document.getElementById("app") as any).getItems().map((i: any) => i.getId())
  );

  // partial-update, then update (undo puts the old version back)
  await page.evaluate((id) => {
    const app = document.getElementById("app") as any;
    app.partialItemUpdateById(id, { x1: -260 });
    app.commitHistory();
  }, rectId);
  await inSync();
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  await inSync();

  // reorder, remove, clear
  await page.evaluate(
    (id) => (document.getElementById("app") as any).bringItemToFront(id),
    rectId
  );
  await inSync();

  // undoing the removal of an item below another puts it back below
  await page.evaluate(() => {
    const app = document.getElementById("app") as any;
    app.removeItemById(app.getItems()[0].getId(), true);
  });
  await inSync();
  await page.evaluate(() => (document.getElementById("app") as any).undo());
  expect(
    await page.evaluate(() =>
      (document.getElementById("app") as any).getItems().map((i: any) => i.getType())
    )
  ).toEqual(["arrow", "rect"]);
  await inSync();

  await page.evaluate(
    (id) => (document.getElementById("app") as any).removeItemById(id, true),
    rectId
  );
  await inSync();
  await page.evaluate(() =>
    (document.getElementById("app") as any).clearWhiteboard()
  );
  await expect
    .poll(async () => (await exported(page, "second")).length)
    .toBe(0);
});

for (const path of ["/", "/app.html", "/api.html"]) {
  test(`${path} has a canonical URL and a share card`, async ({ page, request }) => {
    await page.goto(path);
    const head = await page.evaluate(() => {
      const meta = (selector: string) =>
        document.head.querySelector(selector)?.getAttribute("content") ?? null;
      return {
        canonical: document.head
          .querySelector('link[rel="canonical"]')
          ?.getAttribute("href"),
        description: meta('meta[name="description"]'),
        ogUrl: meta('meta[property="og:url"]'),
        ogTitle: meta('meta[property="og:title"]'),
        ogDescription: meta('meta[property="og:description"]'),
        ogImage: meta('meta[property="og:image"]'),
        twitterCard: meta('meta[name="twitter:card"]'),
      };
    });

    const url = `https://simple-whiteboard.ludovicm67.fr${path}`;
    expect(head.canonical).toBe(url);
    expect(head.ogUrl).toBe(url);
    expect(head.ogTitle).toBeTruthy();
    expect(head.description).toBeTruthy();
    expect(head.ogDescription).toBe(head.description);
    expect(head.twitterCard).toBe("summary_large_image");

    // The image is served by the site itself.
    const image = await request.get(new URL(head.ogImage!).pathname);
    expect(image.ok()).toBe(true);
    expect(image.headers()["content-type"]).toBe("image/png");
    const bytes = await image.body();
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  });
}
