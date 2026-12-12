import {
  healthSchema,
  instanceSchema,
  problemMediaType,
  problemSchema,
  problemTypes,
} from "@nothomealone/contracts";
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

  it("answers the instance's default language", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/instance" });
    expect(response.statusCode).toBe(200);
    expect(instanceSchema.parse(response.json())).toEqual({ defaultLanguage: "en" });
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
