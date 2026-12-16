import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appSignInRedirectUris, publisherGoogleServerClientId } from "./app-sign-in.ts";

/**
 * The app link has one source on each side: `appSignInRedirectUris` for the server, the
 * `nha.appSignInRedirectUri` Gradle property for the app, which feeds the manifest's intent filter
 * and the redirect_uri the app sends (docs/mobile-app/decisions/0023). These keep the two agreeing.
 */
const mobile = new URL("../../../apps/mobile/", import.meta.url);

function gradleProperty(name: string): string | undefined {
  const properties = readFileSync(new URL("gradle.properties", mobile), "utf8");
  const line = properties
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim();
}

const manifest = readFileSync(new URL("androidApp/src/main/AndroidManifest.xml", mobile), "utf8");

/** The intent filters that let a browser open the app with a link, as written. */
function browsableIntentFilters(): string[] {
  return [...manifest.matchAll(/<intent-filter[^>]*>([\s\S]*?)<\/intent-filter>/g)]
    .map(([, body = ""]) => body)
    .filter((body) => body.includes('android:name="android.intent.category.BROWSABLE"'));
}

/** The application ID, in reverse domain order as RFC 8252 §7.1 asks of a private-use scheme. */
const applicationId = /applicationId\s*=\s*"([^"]+)"/.exec(
  readFileSync(new URL("androidApp/build.gradle.kts", mobile), "utf8"),
)?.[1];

describe("the app's sign-in link", () => {
  it("is one the server sends codes to", () => {
    const link = gradleProperty("nha.appSignInRedirectUri");
    expect(link).toBeDefined();
    expect(appSignInRedirectUris).toContain(link);
  });

  it("is on the app's own scheme, so it needs no domain", () => {
    const link = new URL(gradleProperty("nha.appSignInRedirectUri") ?? "");
    expect(applicationId).toBeDefined();
    expect(link.protocol).toBe(`${applicationId}:`);
    expect(link.host).toBe("");
    expect(link.search).toBe("");
    expect(link.hash).toBe("");
  });

  it("is no web link, so no domain has to verify it", () => {
    for (const link of appSignInRedirectUris) {
      expect(new URL(link).protocol).not.toMatch(/^https?:$/);
    }
    expect(manifest).not.toContain("android:autoVerify");
  });

  it("reaches the manifest through the Gradle placeholder only", () => {
    const filters = browsableIntentFilters();
    expect(filters).toHaveLength(1);
    const [filter = ""] = filters;
    expect(filter).toContain('<data android:scheme="${appSignInScheme}" />');
    expect(filter).toContain('android:name="android.intent.action.VIEW"');

    const link = new URL(gradleProperty("nha.appSignInRedirectUri") ?? "");
    expect(manifest).not.toContain(link.protocol);
  });
});

/**
 * The publisher's Google Web client ID has one source on each side too: the server's trusted
 * audience and the app's `serverClientId` (docs/accounts-and-access/decisions/0026).
 */
describe("the publisher's Google Web client", () => {
  it("is the same ID for the server and the app", () => {
    expect(gradleProperty("nha.googleServerClientId")).toBe(publisherGoogleServerClientId);
  });

  it("is empty, turning phone sign-in off, or a Google OAuth client ID", () => {
    expect(publisherGoogleServerClientId).toMatch(
      /^(?:|[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com)$/,
    );
  });
});
