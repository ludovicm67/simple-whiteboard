---
"@ludovicm67/simple-whiteboard": patch
---

The package now states the Node.js version its development tools need:
`engines.node` is `>=22.18`, the first Node.js 22 release that runs
TypeScript files without a flag. The component itself runs in the browser,
so apps are not affected; npm only warns when the package is installed with
an older Node.js.
