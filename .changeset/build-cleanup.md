---
"@ludovicm67/simple-whiteboard": minor
---

Add an `exports` map to the package. Its entry points are now the package
root, `./standalone` (the single-file build, see the entry about
dependencies) and `package.json`: imports reaching into `dist/` files no
longer resolve. The types that custom tools and items use in their signatures
(`DrawingContext`, `BoundingRect`, `Point`, `ResizeHandle`, `RoughCanvas`,
`RoughCanvasOptions`, `CoordsContext` and `Placement`) are now exported from
the package root, so they no longer need a deep import.

The bundle is also about 33 kB smaller (before compression): the 14 regional
locales that were exact copies of their base language (`fr-FR`, `en-US`,
`pt-BR`, …) are no longer bundled, and i18next falls back to the base language
for them. All 24 locale codes are still supported.
