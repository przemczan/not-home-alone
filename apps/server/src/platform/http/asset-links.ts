import type { AndroidApp } from "@nothomealone/contracts";
import type { FastifyInstance } from "fastify";

/** Where Android looks for the apps a site trusts with its sign-in credentials. */
export const ASSET_LINKS_PATH = "/.well-known/assetlinks.json";

/**
 * What a site grants an app that uses its passkeys. Google's passkey setup asks for both:
 * https://developer.android.com/identity/credential-manager/prerequisites
 */
const PASSKEY_RELATIONS: readonly string[] = [
  "delegate_permission/common.handle_all_urls",
  "delegate_permission/common.get_login_creds",
];

/** One Digital Asset Links statement: the site trusts an Android app with its sign-in credentials. */
export interface AssetLinkStatement {
  readonly relation: readonly string[];
  readonly target: {
    readonly namespace: "android_app";
    readonly package_name: string;
    readonly sha256_cert_fingerprints: readonly string[];
  };
}

/** The statements naming each of the app's trusted Android builds. */
export function assetLinkStatements(apps: readonly AndroidApp[]): AssetLinkStatement[] {
  return apps.map((app) => ({
    relation: PASSKEY_RELATIONS,
    target: {
      namespace: "android_app",
      package_name: app.packageName,
      sha256_cert_fingerprints: [certificateFingerprint(app.certificateSha256)],
    },
  }));
}

/** The SHA-256 as Digital Asset Links writes it: uppercase hex bytes joined by colons. */
function certificateFingerprint(sha256: string): string {
  return (sha256.toUpperCase().match(/../g) ?? []).join(":");
}

/**
 * Serves `/.well-known/assetlinks.json`, signed out and whether or not the web app is served, so
 * Credential Manager lets the app's trusted builds use the instance's passkeys
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md). Android fetches it over https
 * from the passkeys' relying-party ID, so it only counts on an instance with a public https domain.
 */
export function registerAssetLinks(app: FastifyInstance, apps: readonly AndroidApp[]): void {
  const statements = assetLinkStatements(apps);
  app.get(ASSET_LINKS_PATH, async (_request, reply) => {
    return reply.type("application/json").send(statements);
  });
}
