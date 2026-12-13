---
"@ludovicm67/simple-whiteboard": minor
---

Stop bundling the dependencies into the package's main file:

- `dist/index.js` now imports Lit, i18next, Rough.js, perfect-freehand, Lucide
  and uuid instead of carrying its own copy of each. Your bundler installs and
  dedupes them like any other dependency: an app that already uses Lit loads it
  only once (and gets Lit's development build while developing). The main file
  is about 74 kB gzipped, a little more than 0.7.1's 72 kB, which had all of
  them inside: this release's new features take most of the room they leave.
  Your bundler adds the dependencies you don't already have.
- A new `dist/standalone.js` (about 100 kB gzipped) keeps everything in one
  minified file, for pages
  without a bundler that load the component from a CDN with
  `<script type="module">`. It is also exported as
  `@ludovicm67/simple-whiteboard/standalone`.

**Breaking:** if you load `dist/index.js` directly in the browser (from a CDN,
without a bundler or an import map), switch to `dist/standalone.js`.
