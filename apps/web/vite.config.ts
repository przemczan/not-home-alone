import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Workspace packages are bundled from their sources, not their built JavaScript.
  resolve: { conditions: ["@nothomealone/source", ...defaultClientConditions] },
  server: { proxy: { "/api": "http://127.0.0.1:8470" } },
  build: { outDir: "dist", assetsDir: "assets" },
});
