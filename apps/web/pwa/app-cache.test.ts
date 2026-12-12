import { describe, expect, it } from "vitest";
import { appCacheName, isStaleAppCache } from "./app-cache.ts";
import { precacheFor } from "./precache.ts";

describe("the app cache", () => {
  it("is named after the build's precache version", () => {
    expect(appCacheName("0123456789abcdef")).toBe("nha-app-0123456789abcdef");
  });

  it("deletes only the earlier builds' caches", () => {
    const current = appCacheName("new");

    expect(isStaleAppCache(appCacheName("old"), current)).toBe(true);
    expect(isStaleAppCache(current, current)).toBe(false);
    // Not the app's: part 6 or the browser may keep caches of their own.
    expect(isStaleAppCache("shopping-list", current)).toBe(false);
  });
});

describe("precacheFor", () => {
  const index = { path: "/index.html", contents: "<!doctype html>" };
  const script = { path: "/assets/index-abc123.js", contents: new Uint8Array([1, 2, 3]) };

  it("lists the build's paths in a stable order", () => {
    expect(precacheFor([index, script]).files).toEqual(["/assets/index-abc123.js", "/index.html"]);
    expect(precacheFor([script, index])).toEqual(precacheFor([index, script]));
  });

  it("makes a new version, so a new cache, when any file changes", () => {
    const before = precacheFor([index, script]).version;

    expect(precacheFor([{ ...index, contents: "<!doctype html>!" }, script]).version).not.toBe(
      before,
    );
    expect(precacheFor([index, { ...script, path: "/assets/index-def456.js" }]).version).not.toBe(
      before,
    );
    expect(precacheFor([index]).version).not.toBe(before);
  });
});
