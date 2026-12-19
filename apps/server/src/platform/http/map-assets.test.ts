import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { loadConfig } from "../config.ts";
import { MAP_ASSETS_CACHE } from "./map-assets.ts";

const INDEX_HTML = "<!doctype html><title>NotHomeAlone</title>";
const GLYPHS = Buffer.from([0x0a, 0x02, 0x08, 0x01]);

describe("the map's fonts and sprites", () => {
  let folder: string;
  let assets: string;
  let webRoot: string;
  let server: TestApp;
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-map-assets-"));
    assets = join(folder, "map-assets");
    const regular = join(assets, "fonts", "Noto Sans Regular");
    await mkdir(regular, { recursive: true });
    await writeFile(join(regular, "0-255.pbf"), GLYPHS);
    // As the release's stacks share ranges: a relative link inside the folder.
    await mkdir(join(assets, "fonts", "Noto Sans Medium"));
    await symlink(
      "../Noto Sans Regular/0-255.pbf",
      join(assets, "fonts", "Noto Sans Medium", "0-255.pbf"),
    );
    // A link that leads out of the folder, which must never be followed.
    await writeFile(join(folder, "secret.json"), '{"secret":true}');
    await symlink("../../secret.json", join(assets, "fonts", "leak.json"));
    await mkdir(join(assets, "sprites", "v4"), { recursive: true });
    await writeFile(join(assets, "sprites", "v4", "light.json"), '{"park":{}}');
    await writeFile(join(assets, "sprites", "v4", "light.png"), Buffer.from([0x89, 0x50]));
    webRoot = join(folder, "web");
    await mkdir(webRoot);
    await writeFile(join(webRoot, "index.html"), INDEX_HTML);
    server = await buildTestApp({
      config: { ...loadConfig({}), mapAssetsDir: assets },
      webRoot,
    });
  });
  afterAll(async () => {
    await server.close();
    await rm(folder, { recursive: true, force: true });
  });

  it("serves a glyph range without sign-in, cached a day and revalidated", async () => {
    const response = await server.app.inject({
      method: "GET",
      url: "/map-assets/fonts/Noto%20Sans%20Regular/0-255.pbf",
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("application/x-protobuf");
    expect(response.headers["cache-control"]).toBe(MAP_ASSETS_CACHE);
    expect(response.headers["etag"]).toBeDefined();
    expect(response.headers["last-modified"]).toBeDefined();
    expect(response.rawPayload).toEqual(GLYPHS);

    const again = await server.app.inject({
      method: "GET",
      url: "/map-assets/fonts/Noto%20Sans%20Regular/0-255.pbf",
      headers: { "if-none-match": String(response.headers["etag"]) },
    });
    expect(again.statusCode).toBe(304);
  });

  it("follows a link that stays inside the folder", async () => {
    const response = await server.app.inject({
      method: "GET",
      url: "/map-assets/fonts/Noto%20Sans%20Medium/0-255.pbf",
    });
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(GLYPHS);
  });

  it.each([
    ["/map-assets/sprites/v4/light.json", "application/json"],
    ["/map-assets/sprites/v4/light.png", "image/png"],
  ])("serves %s as %s", async (url, contentType) => {
    const response = await server.app.inject({ method: "GET", url });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain(contentType);
  });

  it.each([
    "/map-assets/fonts/leak.json",
    "/map-assets/fonts/Noto%20Sans%20Regular/65280-65535.pbf",
    "/map-assets/",
    "/map-assets/fonts",
  ])("answers %s with a 404 problem, never index.html", async (url) => {
    const response = await server.app.inject({ method: "GET", url });
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(response.json()).toMatchObject({ type: problemTypes.notFound });
  });

  // A dot-dot segment, plain or as %2e%2e, is gone once the URL is parsed; an encoded slash isn't.
  it.each(["/map-assets/..%2f..%2fsecret.json", "/map-assets/fonts/..%2f..%2f..%2fsecret.json"])(
    "never answers a file outside the folder for %s",
    async (url) => {
      const response = await server.app.inject({ method: "GET", url });
      expect(response.statusCode).toBeGreaterThanOrEqual(400);
      expect(response.body).not.toContain("secret");
    },
  );

  it("answers GET and HEAD only", async () => {
    const response = await server.app.inject({
      method: "POST",
      url: "/map-assets/sprites/v4/light.json",
    });
    expect(response.statusCode).toBe(404);
  });
});
