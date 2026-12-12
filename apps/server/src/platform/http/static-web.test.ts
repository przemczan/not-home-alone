import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { IMMUTABLE, NO_CACHE } from "./static-web.ts";

const INDEX_HTML = "<!doctype html><title>NotHomeAlone</title>";

describe("the web app", () => {
  let webRoot: string;
  let server: TestApp;
  beforeAll(async () => {
    webRoot = await mkdtemp(join(tmpdir(), "nothomealone-web-"));
    await mkdir(join(webRoot, "assets"));
    await writeFile(join(webRoot, "index.html"), INDEX_HTML);
    await writeFile(join(webRoot, "assets", "app-abc123.js"), "console.log('app');");
    await writeFile(join(webRoot, "manifest.webmanifest"), '{"name":"NotHomeAlone"}');
    await writeFile(
      join(webRoot, "service-worker.js"),
      "self.addEventListener('fetch', () => {});",
    );
    server = await buildTestApp({ webRoot });
  });
  afterAll(async () => {
    await server.close();
    await rm(webRoot, { recursive: true, force: true });
  });

  it("answers a client route with index.html, revalidated", async () => {
    const response = await server.app.inject({ method: "GET", url: "/some/page" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX_HTML);
    expect(response.headers["cache-control"]).toBe(NO_CACHE);
  });

  it("answers the root with index.html, revalidated", async () => {
    const response = await server.app.inject({ method: "GET", url: "/" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX_HTML);
    expect(response.headers["cache-control"]).toBe(NO_CACHE);
  });

  it("caches a hashed asset for good", async () => {
    const response = await server.app.inject({ method: "GET", url: "/assets/app-abc123.js" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe(IMMUTABLE);
  });

  it.each([
    ["/manifest.webmanifest", "application/manifest+json"],
    ["/service-worker.js", "application/javascript"],
  ])("answers %s as %s, revalidated", async (url, contentType) => {
    const response = await server.app.inject({ method: "GET", url });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain(contentType);
    expect(response.headers["cache-control"]).toBe(NO_CACHE);
  });

  it.each([
    ["GET", "/assets/x.js"],
    ["GET", "/api/v1/x"],
    ["POST", "/some/page"],
  ] as const)("answers %s %s with a 404 problem", async (method, url) => {
    const response = await server.app.inject({ method, url });
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(response.json()).toMatchObject({ type: problemTypes.notFound });
  });

  it("still answers the API", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/health" });
    expect(response.json()).toEqual({ status: "ok" });
  });
});

describe("a web app built without its install files", () => {
  let webRoot: string;
  let server: TestApp;
  beforeAll(async () => {
    webRoot = await mkdtemp(join(tmpdir(), "nothomealone-web-"));
    await writeFile(join(webRoot, "index.html"), INDEX_HTML);
    server = await buildTestApp({ webRoot });
  });
  afterAll(async () => {
    await server.close();
    await rm(webRoot, { recursive: true, force: true });
  });

  it.each(["/manifest.webmanifest", "/service-worker.js"])(
    "answers %s with a 404 problem, not index.html",
    async (url) => {
      const response = await server.app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(404);
      expect(response.headers["content-type"]).toContain(problemMediaType);
      expect(response.json()).toMatchObject({ type: problemTypes.notFound });
    },
  );
});
