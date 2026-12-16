import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appSignInRedirectUris, publisherGoogleServerClientId } from "./app-sign-in.ts";

/**
 * The app link has one source on each side: `appSignInRedirectUris` for the server, the
 * `nha.appSignInRedirectUri` Gradle property for the app, which feeds the manifest's intent filter
 * and the redirect_uri the app sends (docs/mobile-app/decisions/0022). These keep the two agreeing.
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

/** The intent filters marked `android:autoVerify="true"`, as written. */
function verifiedIntentFilters(): string[] {
  return [
    ...manifest.matchAll(
      /<intent-filter\s+android:autoVerify="true"\s*>([\s\S]*?)<\/intent-filter>/g,
    ),
  ].map(([, body = ""]) => body);
}

describe("the app's sign-in link", () => {
  it("is one the server sends codes to", () => {
    const link = gradleProperty("nha.appSignInRedirectUri");
    expect(link).toBeDefined();
    expect(appSignInRedirectUris).toContain(link);
  });

  it("is an https link the publisher's domain can verify", () => {
    const link = new URL(gradleProperty("nha.appSignInRedirectUri") ?? "");
    expect(link.protocol).toBe("https:");
    expect(link.search).toBe("");
    expect(link.hash).toBe("");
  });

  it("reaches the manifest through the Gradle placeholders only", () => {
    const filters = verifiedIntentFilters();
    expect(filters).toHaveLength(1);
    const [filter = ""] = filters;
    expect(filter).toContain('android:scheme="https"');
    expect(filter).toContain('android:host="${appSignInHost}"');
    expect(filter).toContain('android:pathPrefix="${appSignInPath}"');
    expect(filter).toContain('android:name="android.intent.action.VIEW"');
    expect(filter).toContain('android:name="android.intent.category.BROWSABLE"');

    const link = new URL(gradleProperty("nha.appSignInRedirectUri") ?? "");
    expect(manifest).not.toContain(link.host);
    expect(manifest).not.toContain(link.pathname);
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
