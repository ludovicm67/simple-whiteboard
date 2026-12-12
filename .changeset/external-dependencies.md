---
"@ludovicm67/simple-whiteboard": minor
---

Stop bundling the dependencies into the package's main file:

- `dist/index.js` now imports Lit, i18next, Rough.js, perfect-freehand, Lucide
  and uuid instead of carrying its own copy of each. Your bundler installs and
  dedupes them like any other dependency: an app that already uses Lit loads it
  only once (and gets Lit's development build while developing). The main file
  is about 55 kB gzipped instead of 86 kB, before your bundler adds the
  dependencies you don't already have.
- A new `dist/standalone.js` keeps everything in one minified file, for pages
  without a bundler that load the component from a CDN with
  `<script type="module">`. It is also exported as
  `@ludovicm67/simple-whiteboard/standalone`.

If you load `dist/index.js` directly in the browser (from a CDN, without a
bundler or an import map), switch to `dist/standalone.js`.
