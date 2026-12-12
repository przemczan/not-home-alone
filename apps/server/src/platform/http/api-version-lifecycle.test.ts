import { randomUUID } from "node:crypto";
import { connect as connectTcp } from "node:net";
import {
  problemMediaType,
  problemSchema,
  problemTypes,
  TUS_VERSION,
  type ApiVersion,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { apiHeaders, buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { ApiVersionLifecycle } from "./api-version-lifecycle.ts";

const deprecatedV1: readonly ApiVersion[] = [
  { version: "v0", state: "retired" },
  { version: "v1", state: "deprecated", deprecation: "2027-03-01", sunset: "2028-03-01" },
  { version: "v2", state: "live" },
];

/** RFC 9745's structured date of 2027-03-01, and RFC 8594's HTTP-date of 2028-03-01. */
const DEPRECATION = `@${String(Date.UTC(2027, 2, 1) / 1000)}`;
const SUNSET = "Wed, 01 Mar 2028 00:00:00 GMT";

/** Sends a WebSocket upgrade to `path` and answers the raw HTTP response. */
async function rawUpgrade(app: TestApp["app"], path: string): Promise<string> {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  const socket = connectTcp(address.port, "127.0.0.1");
  socket.setEncoding("utf8");
  socket.end(
    [
      `GET ${path} HTTP/1.1`,
      `Host: 127.0.0.1:${String(address.port)}`,
      "Connection: Upgrade",
      "Upgrade: websocket",
      "Sec-WebSocket-Version: 13",
      `Sec-WebSocket-Key: ${Buffer.from(randomUUID()).toString("base64")}`,
      "",
      "",
    ].join("\r\n"),
  );
  let response = "";
  for await (const chunk of socket) response += String(chunk);
  return response;
}

describe("ApiVersionLifecycle", () => {
  const lifecycle = new ApiVersionLifecycle(deprecatedV1);

  it("gives a deprecated version's paths its Deprecation and Sunset", () => {
    expect(lifecycle.headersFor("/api/v1/health?x=1")).toEqual({
      deprecation: DEPRECATION,
      sunset: SUNSET,
    });
    expect(lifecycle.headersFor("/api/v1")).toEqual({ deprecation: DEPRECATION, sunset: SUNSET });
  });

  it("gives no headers to a live version, an unversioned path or another prefix", () => {
    expect(lifecycle.headersFor("/api/v2/health")).toEqual({});
    expect(lifecycle.headersFor("/api/meta")).toEqual({});
    expect(lifecycle.headersFor("/api/v10/health")).toEqual({});
    expect(lifecycle.headersFor("/web/api/v1/health")).toEqual({});
  });

  it("finds a retired version only under its own prefix", () => {
    expect(lifecycle.retiredVersionOf("/api/v0/anything")?.version).toBe("v0");
    expect(lifecycle.retiredVersionOf("/api/v01/anything")).toBeUndefined();
    expect(lifecycle.retiredVersionOf("/api/v1/health")).toBeUndefined();
  });

  it("refuses a declared date that isn't one", () => {
    expect(
      () =>
        new ApiVersionLifecycle([
          { version: "v1", state: "deprecated", deprecation: "2027-02-30", sunset: "2028-13-01" },
        ]),
    ).toThrow("is not a date");
  });
});

describe("a live version", () => {
  let server: TestApp;
  afterEach(async () => {
    await server.close();
  });

  it("answers with neither Deprecation nor Sunset", async () => {
    server = await buildTestApp();
    for (const url of ["/api/v1/health", "/api/v1/nowhere"]) {
      const response = await server.app.inject({ method: "GET", url });
      expect(response.headers["deprecation"]).toBeUndefined();
      expect(response.headers["sunset"]).toBeUndefined();
    }
  });
});

describe("a deprecated version", () => {
  let server: TestApp;
  afterEach(async () => {
    await server.close();
  });

  it("marks its JSON answers, problems and upload-protocol answers", async () => {
    server = await buildTestApp({ apiVersions: deprecatedV1 });
    const answers = [
      await server.app.inject({ method: "GET", url: "/api/v1/health" }),
      await server.app.inject({ method: "GET", url: "/api/v1/members" }),
      await server.app.inject({ method: "GET", url: "/api/v1/nowhere" }),
      await server.app.inject({ method: "POST", url: "/api/v1/uploads", headers: apiHeaders }),
    ];
    expect(answers.map((answer) => answer.statusCode)).toEqual([200, 401, 404, 412]);
    expect(answers[3]?.headers["tus-resumable"]).toBe(TUS_VERSION);
    for (const answer of answers) {
      expect(answer.headers["deprecation"]).toBe(DEPRECATION);
      expect(answer.headers["sunset"]).toBe(SUNSET);
    }
  });

  it("leaves the meta endpoint unmarked", async () => {
    server = await buildTestApp({ apiVersions: deprecatedV1 });
    const response = await server.app.inject({ method: "GET", url: "/api/meta" });
    expect(response.headers["deprecation"]).toBeUndefined();
  });

  it("marks a refused live-updates upgrade", async () => {
    server = await buildTestApp({ apiVersions: deprecatedV1 });
    const response = await rawUpgrade(server.app, "/api/v1/events");
    // Refused for having no Origin, before any session is looked at.
    expect(response).toMatch(/^HTTP\/1\.1 403 /);
    expect(response).toContain(`deprecation: ${DEPRECATION}\r\n`);
    expect(response).toContain(`sunset: ${SUNSET}\r\n`);
  });
});

describe("a retired version", () => {
  let server: TestApp;
  afterEach(async () => {
    await server.close();
  });

  it.each([
    ["GET", "/api/v1/health"],
    ["POST", "/api/v1/session"],
    ["GET", "/api/v1/nowhere"],
    ["POST", "/api/v1/nowhere"],
    ["PATCH", "/api/v1/uploads/some-upload"],
  ] as const)("answers %s %s with 410 api-version-retired", async (method, url) => {
    server = await buildTestApp({ apiVersions: [{ version: "v1", state: "retired" }] });
    const response = await server.app.inject({ method, url });
    expect(response.statusCode).toBe(410);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(problemSchema.parse(response.json())).toMatchObject({
      type: problemTypes.apiVersionRetired,
      status: 410,
    });
  });

  it("answers a version retired before the live one with 410 too", async () => {
    server = await buildTestApp({ apiVersions: deprecatedV1 });
    for (const method of ["GET", "POST"] as const) {
      const response = await server.app.inject({ method, url: "/api/v0/members" });
      expect(response.statusCode).toBe(410);
      expect(problemSchema.parse(response.json()).type).toBe(problemTypes.apiVersionRetired);
    }
  });

  it("refuses a live-updates upgrade with a 410 problem", async () => {
    server = await buildTestApp({ apiVersions: [{ version: "v1", state: "retired" }] });
    const response = await rawUpgrade(server.app, "/api/v1/events");
    expect(response).toMatch(/^HTTP\/1\.1 410 Gone\r\n/);
    expect(response).toContain(`Content-Type: ${problemMediaType}\r\n`);
    expect(response).toContain(problemTypes.apiVersionRetired);
  });
});
