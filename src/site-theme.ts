/**
 * Theme switch for the site (index.html, api.html, 404.html, app.html).
 *
 * The pages follow the visitor's OS preference on their own — the palettes in
 * `site.css` and `index.css` are built on `light-dark()`, which reads
 * `color-scheme`. This module only handles the explicit choice: clicking the
 * nav toggle pins a theme by setting `data-theme` on `<html>`, which narrows
 * that scheme, and remembers it. The whiteboards on the page follow along
 * through their `theme` attribute.
 *
 * A tiny copy of the "read the stored theme" step is inlined in each page's
 * `<head>`, because this module runs too late to prevent a flash of the wrong
 * theme when a visitor has pinned one.
 */

/** Where the explicit choice is remembered. Shared with the inline snippet. */
const STORAGE_KEY = "sw-site-theme";

type Theme = "light" | "dark";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

/** The theme currently displayed, pinned or inherited from the OS. */
const activeTheme = (): Theme => {
  const pinned = document.documentElement.dataset.theme;
  if (pinned === "light" || pinned === "dark") {
    return pinned;
  }
  return darkQuery.matches ? "dark" : "light";
};

/**
 * Give the page's whiteboards the site's theme: the pinned one, or the OS
 * preference (`auto`) while none is pinned.
 */
const syncBoards = (): void => {
  const pinned = document.documentElement.dataset.theme;
  const theme = pinned === "light" || pinned === "dark" ? pinned : "auto";
  document
    .querySelectorAll("simple-whiteboard")
    .forEach((board) => board.setAttribute("theme", theme));
};

const applyTheme = (theme: Theme): void => {
  document.documentElement.dataset.theme = theme;
  syncBoards();
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage unavailable (private mode, blocked cookies) — the choice simply
    // does not outlive the page.
  }
};

/**
 * Keep the button's accessible name in sync: the icon shows the theme it
 * switches to, and so should the label.
 */
const labelToggle = (button: HTMLElement): void => {
  const next = activeTheme() === "dark" ? "light" : "dark";
  const label = `Switch to the ${next} theme`;
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
};

syncBoards();

const button = document.querySelector<HTMLButtonElement>("[data-theme-toggle]");
if (button) {
  labelToggle(button);
  button.addEventListener("click", () => {
    applyTheme(activeTheme() === "dark" ? "light" : "dark");
    labelToggle(button);
  });
  // While no choice is pinned, the OS can still flip the theme under us.
  darkQuery.addEventListener("change", () => labelToggle(button));
}
