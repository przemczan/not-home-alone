import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { HtmlTagDescriptor, Plugin } from "vite";
import { PRECACHE_PLACEHOLDER } from "./app-cache.ts";
import { MANIFEST_PATH, manifestIcons, themeColours, webManifest } from "./manifest.ts";
import { precacheFor } from "./precache.ts";

const require = createRequire(import.meta.url);
const BRAND = "@nothomealone/design-system/brand/";
const brandSpecifier = /\bhref="(@nothomealone\/design-system\/brand\/[\w.-]+)"/g;

const indexHtml = fileURLToPath(new URL("../index.html", import.meta.url));
const serviceWorkerSource = fileURLToPath(new URL("service-worker.ts", import.meta.url));
const SERVICE_WORKER_ENTRY = "service-worker";
/** Unhashed, at the root: its URL is the worker's identity and its scope is the whole app. */
const SERVICE_WORKER_FILE = "service-worker.js";

/** The path of a file on disk as the dev server serves it. */
function devServerUrl(file: string): string {
  return `/@fs/${file.split(sep).join("/").replace(/^\//, "")}`;
}

/**
 * Makes the web app installable (docs/product/decisions/0011-across-modules.md):
 *
 * - lets `index.html` link the design system's brand files by their package export,
 *   `@nothomealone/design-system/brand/…`, which Vite doesn't resolve in HTML;
 * - adds the manifest link and the light and dark `theme-color` metas, from the tokens;
 * - writes `/manifest.webmanifest`, with the brand's PNG icons as hashed assets;
 * - builds `pwa/service-worker.ts` to `/service-worker.js` and gives it the build's precache.
 *
 * Every URL it writes is a path on the app's own origin, as the CSP needs.
 */
export function appInstall(): Plugin {
  const colours = themeColours();
  const iconReferences = new Map<string, string>();
  let serve = false;
  let root = "";

  return {
    name: "nha-app-install",

    config(_config, { command }) {
      if (command !== "build") return undefined;
      return {
        build: {
          rolldownOptions: {
            input: { index: indexHtml, [SERVICE_WORKER_ENTRY]: serviceWorkerSource },
            output: {
              entryFileNames: (chunk) =>
                chunk.name === SERVICE_WORKER_ENTRY
                  ? SERVICE_WORKER_FILE
                  : "assets/[name]-[hash].js",
            },
          },
        },
      };
    },

    configResolved(config) {
      serve = config.command === "serve";
      root = config.root;
    },

    configureServer(server) {
      const manifest = JSON.stringify(
        webManifest((file) => devServerUrl(require.resolve(`${BRAND}${file}`)), colours),
      );
      server.middlewares.use(MANIFEST_PATH, (_request, response) => {
        response.setHeader("content-type", "application/manifest+json");
        response.end(manifest);
      });
    },

    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const linked = html.replaceAll(brandSpecifier, (_match, specifier: string) => {
          const file = require.resolve(specifier);
          return `href="${serve ? devServerUrl(file) : relative(root, file).split(sep).join("/")}"`;
        });
        return { html: linked, tags: headTags(colours) };
      },
    },

    buildStart() {
      if (serve) return;
      for (const { file } of manifestIcons) {
        if (iconReferences.has(file)) continue;
        const source = readFileSync(require.resolve(`${BRAND}${file}`));
        iconReferences.set(file, this.emitFile({ type: "asset", name: file, source }));
      }
    },

    generateBundle: {
      // After Vite's own plugins have added index.html and the assets.
      order: "post",
      handler(_options, bundle) {
        const iconUrl = (file: string): string => {
          const reference = iconReferences.get(file);
          if (reference === undefined) throw new Error(`The build emitted no icon ${file}.`);
          return `/${this.getFileName(reference)}`;
        };
        const manifest = `${JSON.stringify(webManifest(iconUrl, colours), null, 2)}\n`;
        this.emitFile({ type: "asset", fileName: MANIFEST_PATH.slice(1), source: manifest });

        const worker = bundle[SERVICE_WORKER_FILE];
        if (worker?.type !== "chunk") throw new Error(`The build has no ${SERVICE_WORKER_FILE}.`);
        // A classic worker script: it can't import a chunk it shares with the app.
        if (worker.imports.length > 0 || worker.dynamicImports.length > 0) {
          throw new Error(`${SERVICE_WORKER_FILE} must stand alone, but imports other chunks.`);
        }
        if (!worker.code.includes(PRECACHE_PLACEHOLDER)) {
          throw new Error(`${SERVICE_WORKER_FILE} no longer reads ${PRECACHE_PLACEHOLDER}.`);
        }

        // The worker isn't precached; the manifest is listed apart, below.
        const listedApart = new Set([SERVICE_WORKER_FILE, MANIFEST_PATH.slice(1)]);
        const precache = precacheFor([
          ...Object.values(bundle)
            .filter((file) => !listedApart.has(file.fileName) && !file.fileName.endsWith(".map"))
            .map((file) => ({
              path: `/${file.fileName}`,
              contents: file.type === "chunk" ? file.code : file.source,
            })),
          // Rolldown doesn't add a file emitted in this hook to `bundle`.
          { path: MANIFEST_PATH, contents: manifest },
        ]);
        worker.code = worker.code.replaceAll(PRECACHE_PLACEHOLDER, JSON.stringify(precache));
      },
    },
  };
}

/** The head tags whose values come from the build, not from index.html. */
function headTags(colours: { readonly light: string; readonly dark: string }): HtmlTagDescriptor[] {
  return [
    { tag: "link", attrs: { rel: "manifest", href: MANIFEST_PATH }, injectTo: "head" },
    ...(["light", "dark"] as const).map((scheme): HtmlTagDescriptor => ({
      tag: "meta",
      attrs: {
        name: "theme-color",
        media: `(prefers-color-scheme: ${scheme})`,
        content: colours[scheme],
      },
      injectTo: "head",
    })),
  ];
}
