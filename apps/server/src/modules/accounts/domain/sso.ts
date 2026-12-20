import type { MemberAdder } from "./member.ts";
import { normalizeEmail } from "./profile.ts";

/**
 * docs/accounts-and-access/decisions/0002-sso-providers.md and
 * docs/accounts-and-access/decisions/0029-facebook-and-microsoft-sign-in.md and
 * docs/accounts-and-access/decisions/0030-apple-sign-in.md: signing in with Google, GitHub,
 * Facebook, Microsoft, Apple or a generic OpenID Connect provider. A sign-in matches only the
 * provider's (issuer, subject), never an email.
 */
export const ssoProviderKinds = [
  "google",
  "github",
  "facebook",
  "microsoft",
  "apple",
  "oidc",
] as const;
export type SsoProviderKind = (typeof ssoProviderKinds)[number];

/** The issuers of the kinds that aren't generic, which never change. */
export const GOOGLE_ISSUER = "https://accounts.google.com";
export const GITHUB_ISSUER = "https://github.com";
export const FACEBOOK_ISSUER = "https://www.facebook.com";
export const APPLE_ISSUER = "https://appleid.apple.com";

/**
 * The issuer a kind always has; a generic OIDC provider's is the admin's to give, and a Microsoft
 * provider's follows its accounts ({@link microsoftIssuerOf}).
 */
export function fixedIssuerOf(kind: SsoProviderKind): string | null {
  if (kind === "google") return GOOGLE_ISSUER;
  if (kind === "github") return GITHUB_ISSUER;
  if (kind === "facebook") return FACEBOOK_ISSUER;
  if (kind === "apple") return APPLE_ISSUER;
  return null;
}

/** Whether the admin gives the kind's issuer, which discovery then checks: a generic provider's. */
export function isIssuerGiven(kind: SsoProviderKind): boolean {
  return kind === "oidc";
}

/**
 * Whether the kind's subjects are scoped to the app registration, so a new client ID would orphan
 * every linked sign-in: its client ID can't change while any are linked (0029).
 */
export function isSubjectScopedToClient(kind: SsoProviderKind): boolean {
  return kind === "facebook" || kind === "microsoft";
}

const MICROSOFT_LOGIN = "https://login.microsoftonline.com";

/** The tenant of every personal Microsoft account. */
export const MICROSOFT_CONSUMERS_TENANT_ID = "9188040d-6c67-4c5b-b112-36a304b66dad";

/**
 * The issuer of a Microsoft provider open to every tenant, as Microsoft's own discovery names it:
 * a token's issuer must be it with the token's own `tid` in place of `{tenantid}`, never just any
 * issuer of its shape.
 */
export const MICROSOFT_TENANT_ISSUER_TEMPLATE = `${MICROSOFT_LOGIN}/{tenantid}/v2.0`;

export type MicrosoftAccountChoice =
  "personal" | "personal-and-work-or-school" | "one-organisation";

/** Which Microsoft accounts may sign in; the tenant ID is set for one organisation only. */
export interface MicrosoftAccounts {
  readonly choice: MicrosoftAccountChoice;
  readonly tenantId: string | null;
}

/** The issuer of one Microsoft tenant's tokens. */
export function microsoftTenantIssuer(tenantId: string): string {
  return MICROSOFT_TENANT_ISSUER_TEMPLATE.replace("{tenantid}", tenantId);
}

/** The issuer a Microsoft provider has for its accounts; the provider stores only this. */
export function microsoftIssuerOf(accounts: MicrosoftAccounts): string {
  if (accounts.choice === "personal") return microsoftTenantIssuer(MICROSOFT_CONSUMERS_TENANT_ID);
  if (accounts.choice === "personal-and-work-or-school") return MICROSOFT_TENANT_ISSUER_TEMPLATE;
  if (accounts.tenantId === null) throw new Error("One organisation needs its tenant ID");
  return microsoftTenantIssuer(accounts.tenantId);
}

const MICROSOFT_TENANT_ISSUER = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]{36})\/v2\.0$/;

/** The accounts a Microsoft provider's stored issuer lets sign in, or null for another issuer. */
export function microsoftAccountsOf(issuer: string): MicrosoftAccounts | null {
  if (issuer === MICROSOFT_TENANT_ISSUER_TEMPLATE) {
    return { choice: "personal-and-work-or-school", tenantId: null };
  }
  const tenantId = MICROSOFT_TENANT_ISSUER.exec(issuer)?.[1];
  if (tenantId === undefined) return null;
  return tenantId === MICROSOFT_CONSUMERS_TENANT_ID
    ? { choice: "personal", tenantId: null }
    : { choice: "one-organisation", tenantId };
}

/**
 * The issuer a new provider has, or undefined when what it needs wasn't given: a kind's fixed one,
 * a Microsoft provider's for its accounts, or the generic provider's own.
 */
export function issuerOfNewProvider(
  kind: SsoProviderKind,
  given: { readonly issuer?: string | undefined; readonly microsoftAccounts?: MicrosoftAccounts },
): string | undefined {
  const fixed = fixedIssuerOf(kind);
  if (fixed !== null) return fixed;
  if (kind === "microsoft") {
    return microsoftIssuerOf(given.microsoftAccounts ?? { choice: "personal", tenantId: null });
  }
  return given.issuer;
}

/**
 * The issuer a change gives the provider, the one it has when the change keeps it, or a refusal:
 * only a generic provider's issuer is given, and only a Microsoft provider's accounts.
 */
export function issuerOfChange(
  provider: Pick<SsoProvider, "kind" | "issuer">,
  change: {
    readonly issuer?: string | undefined;
    readonly microsoftAccounts?: MicrosoftAccounts | undefined;
  },
): { readonly issuer: string } | { readonly refusal: string } {
  if (change.microsoftAccounts !== undefined) {
    if (provider.kind !== "microsoft")
      return { refusal: "Only a Microsoft provider has accounts to choose." };
    return { issuer: microsoftIssuerOf(change.microsoftAccounts) };
  }
  if (change.issuer === undefined || change.issuer === provider.issuer) {
    return { issuer: provider.issuer };
  }
  if (!isIssuerGiven(provider.kind)) {
    return { refusal: "Only a generic provider's issuer can be given." };
  }
  return { issuer: change.issuer };
}

/**
 * Whether an identity's issuer may be the provider's: the provider's own, or, for a Microsoft
 * provider open to every tenant, a tenant's issuer of the template's shape. This is the second line
 * only: the protocol accepts a token's issuer only when it is the template with the token's own
 * `tid` filled in.
 */
export function isIssuerOfProvider(providerIssuer: string, identityIssuer: string): boolean {
  if (identityIssuer === providerIssuer) return true;
  return (
    providerIssuer === MICROSOFT_TENANT_ISSUER_TEMPLATE &&
    MICROSOFT_TENANT_ISSUER.test(identityIssuer)
  );
}

/**
 * Whether two providers' issuers would vouch for the same identities: the same issuer, or a
 * Microsoft provider open to every tenant beside another Microsoft one. A family's providers never
 * overlap, so a link belongs to one provider, which alone can sign it in.
 */
export function issuersOverlap(issuer: string, otherIssuer: string): boolean {
  return isIssuerOfProvider(issuer, otherIssuer) || isIssuerOfProvider(otherIssuer, issuer);
}

/** What a round trip to a provider is for. */
export type SsoFlowPurpose = "sign-in" | "link" | "confirm" | "join";

/**
 * The Apple developer team and Sign in with Apple key an Apple provider signs its client secret
 * with; the key's private key is the provider's sealed client secret (0030).
 */
export interface AppleKey {
  readonly teamId: string;
  readonly keyId: string;
}

/** A provider an admin set up. */
export interface SsoProvider {
  readonly id: string;
  readonly familyId: string;
  readonly kind: SsoProviderKind;
  readonly name: string;
  /**
   * Exactly as discovery answers it; links match on it, so it never changes while any exist. A
   * Microsoft provider open to every tenant has {@link MICROSOFT_TENANT_ISSUER_TEMPLATE}, and its
   * links each tenant's own issuer.
   */
  readonly issuer: string;
  readonly clientId: string;
  /**
   * Sealed with the instance's secret key, for the provider's id; never answered. An Apple
   * provider's is its key's private key.
   */
  readonly clientSecretSealed: Buffer;
  /** An Apple provider's team and key; null for the other kinds. */
  readonly appleKey: AppleKey | null;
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
 * The email a provider vouched for, and whether it counts as verified, as the protocol counted it
 * for the provider (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 */
export function linkEmailOf(identity: {
  readonly email?: string;
  readonly emailVerified?: boolean;
}): SsoLinkEmail {
  const email = identity.email === undefined ? "" : normalizeEmail(identity.email);
  if (email === "") return { email: null, emailVerified: false };
  return { email, emailVerified: identity.emailVerified === true };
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
  /** Null for a provider with no ID token, such as GitHub's. */
  readonly nonce: string | null;
  readonly state: string;
  readonly sharedDevice: boolean;
  readonly returnTo: string | null;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  /**
   * The answer a provider posted to the callback (`response_mode=form_post`), sealed for the flow,
   * until the browser brings it back to the callback with the flow's cookie; null until then.
   */
  readonly postedCallbackSealed: Buffer | null;
  /** The SHA-256 of the one-time reference the browser brings the posted answer back with. */
  readonly postedReferenceHash: Buffer | null;
}

/** Only an admin sets up SSO providers. */
export function maySetUpSso(actor: MemberAdder): boolean {
  return actor.role === "parent" && actor.isAdmin;
}

/** A flow lasts 10 minutes and works once. */
export const SSO_FLOW_LIFETIME_MS = 10 * 60 * 1000;

/** The redirect URI a provider sends the browser back to, which the admin registers with it. */
export function ssoRedirectUri(instanceOrigin: string, providerId: string): string {
  return `${instanceOrigin}${ssoCallbackPath(providerId)}`;
}

/** The callback's path on this instance. */
export function ssoCallbackPath(providerId: string): string {
  return `/api/v1/sso/${encodeURIComponent(providerId)}/callback`;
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
