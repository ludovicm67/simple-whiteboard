---
"@ludovicm67/simple-whiteboard": minor
---

Add an `exports` map to the package. Its entry points are now the package
root, `./standalone` (the single-file build, see the entry about
dependencies) and `package.json`. **Breaking:** imports reaching into `dist/`
files no longer resolve. The types that custom tools and items use in their signatures
(`DrawingContext`, `BoundingRect`, `Point`, `ResizeHandle`, `RoughCanvas`,
`RoughCanvasOptions`, `CoordsContext` and `Placement`) are now exported from
the package root, so they no longer need a deep import.

The 14 regional locales that were exact copies of their base language
(`fr-FR`, `en-US`, `pt-BR`, …) are no longer bundled: i18next falls back to
the base language for them, so every locale code accepted before still
works.
