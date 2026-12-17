import type { MemberAdder } from "./member.ts";
import { normalizeEmail } from "./profile.ts";

/**
 * docs/accounts-and-access/decisions/0002-sso-providers.md: signing in with Google, GitHub or a
 * generic OpenID Connect provider. A sign-in matches only the provider's (issuer, subject), never an
 * email.
 */
export const ssoProviderKinds = ["google", "github", "oidc"] as const;
export type SsoProviderKind = (typeof ssoProviderKinds)[number];

/** The issuers of the kinds that aren't generic, which never change. */
export const GOOGLE_ISSUER = "https://accounts.google.com";
export const GITHUB_ISSUER = "https://github.com";

/** The issuer a kind always has; a generic OIDC provider's is the admin's to give. */
export function fixedIssuerOf(kind: SsoProviderKind): string | null {
  if (kind === "google") return GOOGLE_ISSUER;
  if (kind === "github") return GITHUB_ISSUER;
  return null;
}

/** What a round trip to a provider is for. */
export type SsoFlowPurpose = "sign-in" | "link" | "confirm" | "join";

/** A provider an admin set up. */
export interface SsoProvider {
  readonly id: string;
  readonly familyId: string;
  readonly kind: SsoProviderKind;
  readonly name: string;
  /** Exactly as discovery answers it; links match on it, so it never changes while any exist. */
  readonly issuer: string;
  readonly clientId: string;
  /** Sealed with the instance's secret key, for the provider's id; never answered. */
  readonly clientSecretSealed: Buffer;
  readonly enabled: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * The provider a phone Google account signs the native app in through
 * (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md): the family's enabled
 * Google provider, while the publisher's Google client is set; null while it isn't offered.
 */
export function googleAccountSignInProvider(
  providers: readonly SsoProvider[],
  googleServerClientId: string,
): SsoProvider | null {
  if (googleServerClientId === "") return null;
  return providers.find((provider) => provider.kind === "google" && provider.enabled) ?? null;
}

/** A member's sign-in with a provider: its (issuer, subject) alone matches a sign-in. */
export interface SsoLink {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly providerId: string;
  readonly issuer: string;
  readonly subject: string;
  /**
   * What the provider said the email was at the link's last sign-in. Sign-in never matches on it
   * (0002); the member may make it their account email only while `emailVerified`
   * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
   */
  readonly email: string | null;
  /** Whether the provider marked `email` verified at the last sign-in. */
  readonly emailVerified: boolean;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
}

/** What a sign-in tells of the identity's email, which each sign-in refreshes on its link. */
export interface SsoLinkEmail {
  readonly email: string | null;
  readonly emailVerified: boolean;
}

/**
 * The email a provider vouched for, and whether it counts as verified: Google verifies every
 * account's email, GitHub and generic OpenID Connect providers say so themselves
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 */
export function linkEmailOf(
  kind: SsoProviderKind,
  identity: { readonly email?: string; readonly emailVerified?: boolean },
): SsoLinkEmail {
  const email = identity.email === undefined ? "" : normalizeEmail(identity.email);
  if (email === "") return { email: null, emailVerified: false };
  return { email, emailVerified: kind === "google" || identity.emailVerified === true };
}

/** A link with what the member sees of its provider. */
export interface SsoLinkView {
  readonly link: SsoLink;
  readonly providerKind: SsoProviderKind;
  readonly providerName: string;
  readonly providerEnabled: boolean;
}

/** One round trip to a provider, from its start to its callback. */
export interface SsoFlow {
  readonly id: string;
  readonly familyId: string;
  /** The SHA-256 of the flow's token, which only the browser's cookie holds. */
  readonly flowTokenHash: Buffer;
  readonly purpose: SsoFlowPurpose;
  readonly providerId: string;
  /** The member who links or confirms; null for a sign-in or a join. */
  readonly memberId: string | null;
  /** The session a confirmation renews. */
  readonly sessionId: string | null;
  readonly invitationId: string | null;
  readonly joinUsername: string | null;
  readonly joinDisplayName: string | null;
  /** The PKCE code verifier, sealed for the flow's id. */
  readonly codeVerifierSealed: Buffer;
  /** Null for GitHub, which has no ID token. */
  readonly nonce: string | null;
  readonly state: string;
  readonly sharedDevice: boolean;
  readonly returnTo: string | null;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

/** Only an admin sets up SSO providers. */
export function maySetUpSso(actor: MemberAdder): boolean {
  return actor.role === "parent" && actor.isAdmin;
}

/** A flow lasts 10 minutes and works once. */
export const SSO_FLOW_LIFETIME_MS = 10 * 60 * 1000;

/** The redirect URI a provider sends the browser back to, which the admin registers with it. */
export function ssoRedirectUri(instanceOrigin: string, providerId: string): string {
  return `${instanceOrigin}/api/v1/sso/${providerId}/callback`;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * Why a generic OIDC issuer is refused, or null: it is `https://` with no query, fragment or
 * credentials. A loopback `http://` issuer is allowed only outside production, for a local test
 * provider.
 */
export function issuerRefusal(
  issuer: string,
  options: { readonly allowLoopbackHttp: boolean },
): string | null {
  if (!URL.canParse(issuer)) return "An issuer is an https:// URL.";
  const url = new URL(issuer);
  if (url.search !== "" || url.hash !== "" || issuer.includes("?") || issuer.includes("#")) {
    return "An issuer has no query or fragment.";
  }
  if (url.username !== "" || url.password !== "") return "An issuer holds no credentials.";
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname)) {
    return options.allowLoopbackHttp
      ? null
      : "A loopback http:// issuer is allowed only outside production.";
  }
  return "An issuer is an https:// URL.";
}

/** The page a callback sends the browser back to: a path on this instance, never another site. */
export function isInstancePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return false;
  // No backslash, space or control character, which a browser may drop to make `//` of `/ /`.
  if (/[\s\\]/.test(path) || hasControlCharacter(path)) return false;
  const base = "http://instance.invalid";
  return URL.canParse(path, base) && new URL(path, base).origin === base;
}

/** The path with `?error=` added to whatever query it has. */
export function withError(path: string, error: string): string {
  const base = "http://instance.invalid";
  const url = new URL(path, base);
  url.searchParams.set("error", error);
  return `${url.pathname}${url.search}${url.hash}`;
}

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
