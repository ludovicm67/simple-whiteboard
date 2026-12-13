// Loaded in the page by the e2e tests, through the dev server: it resolves
// `lit` as it does for the board's own modules, so a test gets the very Lit
// instance the board uses, whatever the dev server names its files.
export { html } from "lit";
