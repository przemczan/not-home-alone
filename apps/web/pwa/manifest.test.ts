import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadTokenSource, resolveValue } from "@nothomealone/design-system/tokens/source";
import { describe, expect, it } from "vitest";
import { manifestIcons, themeColours, webManifest } from "./manifest.ts";

const require = createRequire(import.meta.url);
const manifest = webManifest((file) => `/assets/${file.replace(".png", "-abc123.png")}`);

/** The width and height a PNG's IHDR chunk gives. */
function pngSize(file: string): { width: number; height: number } {
  const png = readFileSync(require.resolve(`@nothomealone/design-system/brand/${file}`));
  expect(png.toString("ascii", 12, 16)).toBe("IHDR");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Every string value of the manifest, however deep. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(strings);
}

describe("the web manifest", () => {
  it("names the app NotHomeAlone and opens it standalone at the root", () => {
    expect(manifest).toMatchObject({
      name: "NotHomeAlone",
      short_name: "NotHomeAlone",
      id: "/",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
  });

  it("takes its colours from the design system's light --nha-background", () => {
    const bg = resolveValue(loadTokenSource(), "nha-background", "light").toLowerCase();

    expect(manifest.theme_color).toBe(bg);
    expect(manifest.background_color).toBe(bg);
    expect(themeColours()).toEqual({
      light: bg,
      dark: resolveValue(loadTokenSource(), "nha-background", "dark").toLowerCase(),
    });
  });

  it("has 192px and 512px PNG icons, and the 512px one maskable", () => {
    expect(manifest.icons.map(({ sizes, type, purpose }) => ({ sizes, type, purpose }))).toEqual([
      { sizes: "192x192", type: "image/png", purpose: "any" },
      { sizes: "512x512", type: "image/png", purpose: "any" },
      { sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      "/assets/icon-192-abc123.png",
      "/assets/icon-512-abc123.png",
      "/assets/icon-512-abc123.png",
    ]);
  });

  it.each(manifestIcons)("states $file at the size its PNG is", ({ file, size }) => {
    expect(pngSize(file)).toEqual({ width: size, height: size });
  });

  it("has only same-origin paths, no absolute URLs", () => {
    for (const value of strings(manifest)) {
      expect(value).not.toMatch(/^[a-z][a-z\d+.-]*:|^\/\//i);
    }
    for (const value of [manifest.id, manifest.start_url, manifest.scope]) {
      expect(value).toMatch(/^\//);
    }
    for (const icon of manifest.icons) expect(icon.src).toMatch(/^\/(?!\/)/);
  });
});
