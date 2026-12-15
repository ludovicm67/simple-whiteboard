import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests for the whiteboard, run against the Vite dev server.
 *
 * The suite exercises the built component through real browser interaction
 * (clicking the toolbar, dragging on the canvas, keyboard shortcuts, the menu,
 * exports and cross-tab sync) plus the marketing/site pages. The goal is a
 * safety net: a regression in any user-facing feature should fail here.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI runners have 4 cores: two workers, beside the dev server.
  workers: process.env.CI ? 2 : undefined,
  // A stuck run fails well before the job's own time limit, with its report.
  globalTimeout: process.env.CI ? 12 * 60_000 : undefined,
  // On CI, also emit the HTML report so the workflow can upload it as an
  // artifact (the `line` reporter alone writes no `playwright-report/` folder),
  // and GitHub annotations: a failing test, and one that only passed on its
  // retry (flaky), is marked on the pull request, without failing the job.
  reporter: process.env.CI
    ? [["line"], ["github"], ["html", { open: "never" }]]
    : "list",
  use: {
    baseURL: "http://localhost:5173",
    // The trace of the first failure, kept even when the retry passes, so a
    // flaky test can be looked into.
    trace: "retain-on-first-failure",
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173/app.html",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
