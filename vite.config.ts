import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin, type UserConfig } from "vite";
import dts from "unplugin-dts/vite";

/**
 * The package's runtime dependencies. The library build leaves them out of
 * `dist/index.js` (they are installed alongside it, and the app's bundler
 * dedupes them, e.g. a single copy of Lit); only `dist/standalone.js` bundles
 * them.
 */
const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8")
) as { dependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
const DEPENDENCIES = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });

/** Whether an import specifier is one of the dependencies, or a file in one. */
const isDependency = (id: string): boolean =>
  DEPENDENCIES.some((dep) => id === dep || id.startsWith(`${dep}/`));

/** Public origin the site is deployed to (used by the sitemap). */
const SITE_URL = "https://simple-whiteboard.ludovicm67.fr";

/** The pages listed in the sitemap (the 404 page is deliberately excluded). */
const SITE_PAGES = [
  { path: "/", file: "index.html", priority: "1.0" },
  { path: "/app.html", file: "app.html", priority: "0.8" },
  { path: "/api.html", file: "api.html", priority: "0.8" },
];

/**
 * Last modification date (`YYYY-MM-DD`) of a file, taken from git so `lastmod`
 * reflects real content changes rather than the moment we happened to build.
 * Falls back to the build date when git history is unavailable (shallow clone,
 * source tarball, …).
 */
function lastModified(file: string): string {
  try {
    const out = execSync(`git log -1 --format=%cI -- ${file}`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (out) {
      return out.slice(0, 10);
    }
  } catch {
    // No git available — fall through to the build date.
  }
  return new Date().toISOString().slice(0, 10);
}

function buildSitemap(): string {
  const urls = SITE_PAGES.map(
    (page) => `  <url>
    <loc>${SITE_URL}${page.path}</loc>
    <lastmod>${lastModified(page.file)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${page.priority}</priority>
  </url>`
  ).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

/**
 * Emits `sitemap.xml` with build-time dates, and serves the same content from
 * the dev server so it can be checked locally (and by the e2e tests).
 *
 * @param emit Whether to write the file into the build output.
 */
function sitemap(emit: boolean): Plugin {
  return {
    name: "simple-whiteboard:sitemap",
    configureServer(server) {
      server.middlewares.use("/sitemap.xml", (_req, res) => {
        res.setHeader("Content-Type", "application/xml");
        res.end(buildSitemap());
      });
    },
    generateBundle() {
      if (!emit) {
        return;
      }
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: buildSitemap(),
      });
    },
  };
}

export default defineConfig(({ mode, command }): UserConfig => {
  // Site build (`vite build --mode site`): the marketing pages — landing
  // (index.html), the whiteboard demo (app.html), the API reference (api.html)
  // and the 404 page. It is deliberately kept separate from the library build
  // and written to its own `dist-site/` folder, so the published package
  // (`dist/`) only ever contains the library, never the HTML.
  if (mode === "site") {
    return {
      // The HTML is served as written (GitHub Pages compresses it); the JS and
      // CSS it references are minified by Vite.
      plugins: [sitemap(true)],
      build: {
        outDir: "dist-site",
        emptyOutDir: true,
        rollupOptions: {
          input: {
            landing: "./index.html",
            app: "./app.html",
            api: "./api.html",
            notFound: "./404.html",
          },
        },
      },
    };
  }

  // Standalone build (`vite build --mode standalone`, run after the library
  // build): one minified file with every dependency bundled in, for pages that
  // load the component straight from a CDN with `<script type="module">`, with
  // no bundler to resolve the dependencies.
  if (mode === "standalone") {
    return {
      publicDir: false,
      build: {
        emptyOutDir: false,
        lib: {
          entry: "src/index.ts",
          formats: ["es"],
          fileName: () => "standalone.js",
        },
        rollupOptions: {
          output: {
            // A single file: nothing to resolve relative to it.
            codeSplitting: false,
            // Library mode keeps whitespace in ES output; this file is only
            // ever loaded as is, so minify it fully.
            minify: true,
          },
        },
      },
    };
  }

  // Library build (the default, used by `npm run build`): this is what gets
  // published to npm. It only emits the library entry, its chunks, the
  // extracted CSS and the TypeScript declarations — no HTML. Dependencies stay
  // imports, resolved by the app's bundler.
  return {
    // `public/` holds site-only assets (favicons, robots.txt). They must not be
    // copied into the published package, but the dev server (which uses this
    // same branch) still needs to serve them.
    publicDir: command === "build" ? false : "public",
    plugins: [
      dts({
        insertTypesEntry: true,
        // ES module declarations (`.d.mts`) whose relative imports carry an
        // extension, so they resolve under `moduleResolution: node16` and
        // `nodenext` as well as `bundler`.
        outDirs: [{ dir: "dist", moduleFormat: "esm" }],
        // Members tagged `@internal` are public only for the board's own
        // parts: they stay out of the published declarations.
        compilerOptions: { stripInternal: true },
        beforeWriteFile: (filePath, content) => ({
          filePath,
          content: content
            // Rough.js has no `exports` map: Node resolution needs the
            // file extension on its subpaths.
            .replace(/(["'])roughjs\/bin\/(\w+)\1/g, "$1roughjs/bin/$2.js$1")
            // Inferred template types point at `lit-html`, a dependency of
            // Lit rather than of this package; Lit re-exports them.
            .replace(/(["'])lit-html\1/g, "$1lit$1"),
        }),
        // `src/site-theme.ts` only ever runs on the marketing pages, and
        // `src/demo/` on the demo page, so they must not end up in the
        // published package's declarations.
        exclude: ["node_modules/**", "src/site-theme.ts", "src/demo/**"],
      }),
      // Dev-server only: keeps `/sitemap.xml` available while developing.
      sitemap(false),
    ],
    build: {
      sourcemap: true,
      lib: {
        entry: "src/index.ts",
        formats: ["es"],
      },
      rollupOptions: {
        external: isDependency,
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "[name].js",
          assetFileNames: "[name].[ext]",
        },
      },
    },
  };
});
