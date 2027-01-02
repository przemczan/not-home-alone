import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { androidApps } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.ts";
import { buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { ASSET_LINKS_PATH, assetLinkStatements } from "./asset-links.ts";

const releaseStatement = {
  relation: [
    "delegate_permission/common.handle_all_urls",
    "delegate_permission/common.get_login_creds",
  ],
  target: {
    namespace: "android_app",
    package_name: "com.notnullsoft.nothomealone",
    sha256_cert_fingerprints: [
      "E0:BB:46:C2:CB:6B:23:D0:B7:AC:AE:B8:ED:B9:3F:2C:3D:4C:FA:E3:BF:A6:A8:53:BB:6C:CC:19:60:4B:6E:8C",
    ],
  },
};

const debugPackage = "com.notnullsoft.nothomealone.debug";

async function withApp(
  options: Parameters<typeof buildTestApp>[0],
  use: (server: TestApp) => Promise<void>,
): Promise<void> {
  const server = await buildTestApp(options);
  try {
    await use(server);
  } finally {
    await server.close();
  }
}

async function assetLinks(server: TestApp): Promise<unknown> {
  const response = await server.app.inject({ method: "GET", url: ASSET_LINKS_PATH });
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toContain("application/json");
  return response.json();
}

describe("assetLinkStatements", () => {
  it("lets each build get the instance's sign-in credentials, its fingerprint in colon-separated uppercase hex", () => {
    const statements = assetLinkStatements(androidApps);
    expect(statements[0]).toEqual(releaseStatement);
    expect(statements.map((statement) => statement.target.package_name)).toEqual([
      "com.notnullsoft.nothomealone",
      debugPackage,
    ]);
    expect(statements[1]?.relation).toEqual(releaseStatement.relation);
  });
});

describe("/.well-known/assetlinks.json", () => {
  it("names the release and debug builds outside production, signed out and with no web app", async () => {
    await withApp({}, async (server) => {
      const statements = await assetLinks(server);
      expect(statements).toEqual(assetLinkStatements(androidApps));
    });
  });

  it("names only the release build in production, as the debug key is public", async () => {
    const config = loadConfig({
      NODE_ENV: "production",
      PUBLIC_ORIGIN: "https://home.example.org",
    });
    await withApp({ config }, async (server) => {
      expect(await assetLinks(server)).toEqual([releaseStatement]);
    });
  });

  it("is answered by the server, not the web app, while the web app is served", async () => {
    const webRoot = await mkdtemp(join(tmpdir(), "nothomealone-web-"));
    try {
      await writeFile(join(webRoot, "index.html"), "<!doctype html><title>NotHomeAlone</title>");
      await withApp({ webRoot }, async (server) => {
        expect(await assetLinks(server)).toEqual(assetLinkStatements(androidApps));
        // Nor does the page stand in for an answer a program asks for and the server doesn't have.
        for (const url of ["/.well-known/openid-configuration", "/oauth/authorize", "/mcp/sse"]) {
          expect((await server.app.inject({ method: "GET", url })).statusCode, url).toBe(404);
        }
      });
    } finally {
      await rm(webRoot, { recursive: true, force: true });
    }
  });
});
