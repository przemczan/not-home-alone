import { readFile } from "node:fs/promises";
import {
  apiMetaSchema,
  healthSchema,
  instanceSchema,
  problemMediaType,
  problemSchema,
  problemTypes,
} from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "./platform/config.ts";
import { buildTestApp, type TestApp } from "./test-support/test-app.ts";

describe("the app", () => {
  let server: TestApp;
  beforeEach(async () => {
    server = await buildTestApp({ config: loadConfig({ DEFAULT_LANGUAGE: "en" }) });
  });
  afterEach(async () => {
    await server.close();
  });

  it("answers its health", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/health" });
    expect(response.statusCode).toBe(200);
    expect(healthSchema.parse(response.json())).toEqual({ status: "ok" });
  });

  it("answers the instance's default language, out of demo mode by default", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/instance" });
    expect(response.statusCode).toBe(200);
    expect(instanceSchema.parse(response.json())).toEqual({
      defaultLanguage: "en",
      demoMode: false,
    });
  });

  it("says when the instance runs in demo mode", async () => {
    const demo = await buildTestApp({ config: loadConfig({ DEMO_MODE: "true" }) });
    try {
      const response = await demo.app.inject({ method: "GET", url: "/api/v1/instance" });
      expect(instanceSchema.parse(response.json()).demoMode).toBe(true);
    } finally {
      await demo.close();
    }
  });

  it("answers the API versions it speaks and its release, signed out", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/meta" });
    expect(response.statusCode).toBe(200);
    expect(apiMetaSchema.parse(response.json())).toEqual({
      apiVersions: [{ version: "v1" }],
      release: "0.0.0-test",
      appPasskeys: false,
    });
  });

  it("lets the app use passkeys natively only on an https origin", async () => {
    const onHttps = await buildTestApp({
      config: loadConfig({ PUBLIC_ORIGIN: "https://home.example.org" }),
    });
    try {
      const response = await onHttps.app.inject({ method: "GET", url: "/api/meta" });
      expect(apiMetaSchema.parse(response.json()).appPasskeys).toBe(true);
    } finally {
      await onHttps.close();
    }
  });

  it("serves the committed OpenAPI file byte for byte, signed out", async () => {
    const committed = await readFile(openApiFiles.v1);
    const response = await server.app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.rawPayload.equals(committed)).toBe(true);

    const etag = response.headers.etag;
    expect(etag).toMatch(/^"[A-Za-z0-9_-]+"$/);
    const again = await server.app.inject({
      method: "GET",
      url: "/api/v1/openapi.json",
      headers: { "if-none-match": String(etag) },
    });
    expect(again.statusCode).toBe(304);
    expect(again.headers.etag).toBe(etag);
  });

  it("answers an unknown API path with a 404 problem", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/x" });
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(problemSchema.parse(response.json())).toMatchObject({
      type: problemTypes.notFound,
      status: 404,
    });
  });

  it("answers with no web app built with a 404 problem for any other path", async () => {
    const response = await server.app.inject({ method: "GET", url: "/some/page" });
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain(problemMediaType);
  });

  it("sends a content security policy allowing only the instance itself", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/health" });
    const policy = response.headers["content-security-policy"];
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self'");
    // The web app's manifest and service worker, from the instance only.
    expect(policy).toContain("manifest-src 'self'");
    expect(policy).toContain("worker-src 'self'");
    expect(policy).not.toContain("unsafe-inline");
  });

  it("sends the security headers on problems too", async () => {
    const response = await server.app.inject({ method: "DELETE", url: "/api/v1/x" });
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });
});
