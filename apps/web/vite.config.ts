import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";
import { appInstall } from "./pwa/vite-plugin.ts";

/**
 * The build must keep the server's CSP possible: no inline script in `index.html` and no `data:`
 * URLs. The fonts come from the design system's theme.css as hashed files served from the app's
 * own origin (`font-src 'self'`). appInstall() adds the manifest, the icons and the service worker.
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), appInstall()],
  // Workspace packages are bundled from their sources, not their built JavaScript.
  resolve: { conditions: ["@nothomealone/source", ...defaultClientConditions] },
  // The map's fonts and sprites come from the server too (docs/location/maps.md#the-map-file).
  server: {
    proxy: { "/api": "http://127.0.0.1:8470", "/map-assets": "http://127.0.0.1:8470" },
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    // Every asset is a file of its own, never a data: URL inlined into JS or CSS.
    assetsInlineLimit: 0,
    // The polyfill is an inline script; every browser we support has module preload.
    modulePreload: { polyfill: false },
  },
});
