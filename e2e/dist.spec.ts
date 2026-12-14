import { existsSync } from "node:fs";
import { test, drawShape, itemTypes, trackErrors, expect } from "./helpers";

/**
 * The built package, as an app loads it: `dist/index.js` with its
 * dependencies resolved by the app's bundler (here the dev server), and
 * `dist/standalone.js` on its own, with nothing else to load. CI builds the
 * package before the end-to-end tests; locally, run `npm run build` first.
 */
for (const file of ["index.js", "standalone.js"]) {
  test(`dist/${file} defines a board that works`, async ({ page }) => {
    test.skip(
      !process.env.CI && !existsSync(`dist/${file}`),
      "Run `npm run build` first"
    );
    const errors = trackErrors(page);
    await page.goto("/e2e/fixtures/blank.html");
    const scripts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") {
        scripts.push(new URL(request.url()).pathname);
      }
    });
    await page.evaluate(async (path) => {
      await import(/* @vite-ignore */ path);
      document.body.innerHTML = `
        <simple-whiteboard id="app" style="display: block; width: 900px; height: 600px">
          <simple-whiteboard--tool-defaults slot="tools"></simple-whiteboard--tool-defaults>
        </simple-whiteboard>`;
    }, `/dist/${file}`);
    await page.waitForFunction(
      () =>
        (document.getElementById("app") as any)?.shadowRoot?.querySelectorAll(
          ".tools button"
        ).length === 12
    );
    await drawShape(page, "rect", -50, -50, 50, 50);
    await expect.poll(() => itemTypes(page)).toEqual(["rect"]);
    if (file === "standalone.js") {
      // Everything is in the one file.
      expect(scripts).toEqual(["/dist/standalone.js"]);
    }
    expect(errors).toEqual([]);
  });
}
