import { z } from "zod";
import { displayNameSchema, memberIdSchema, usernameSchema } from "./accounts.ts";
import { invitationTokenSchema } from "./invitations.ts";
import { defineRoute, noContent } from "./route.ts";
import {
  ssoLinkIdSchema,
  ssoLinkSchema,
  ssoProviderIdSchema,
  ssoProviderKindSchema,
  type SsoProviderKind,
} from "./sso-link.ts";

export {
  ssoLinkSchema,
  ssoProviderKinds,
  ssoProviderKindSchema,
  type SsoLink,
  type SsoProviderKind,
} from "./sso-link.ts";

/**
 * SSO sign-in with Google, GitHub, Facebook, Microsoft, Apple and generic OpenID Connect
 * (docs/accounts-and-access/decisions/0002-sso-providers.md,
 * docs/accounts-and-access/decisions/0029-facebook-and-microsoft-sign-in.md,
 * docs/accounts-and-access/decisions/0030-apple-sign-in.md). A sign-in matches only on the
 * provider's (issuer, subject), never on an email.
 */

/** The fixed issuers of the providers that aren't generic. */
export const GOOGLE_ISSUER = "https://accounts.google.com";
export const GITHUB_ISSUER = "https://github.com";
export const FACEBOOK_ISSUER = "https://www.facebook.com";
export const APPLE_ISSUER = "https://appleid.apple.com";

/**
 * The issuer a kind always has; a generic OIDC provider's is the admin's to give, and a Microsoft
 * provider's follows the accounts it lets sign in.
 */
export function fixedIssuerOf(kind: SsoProviderKind): string | null {
  if (kind === "google") return GOOGLE_ISSUER;
  if (kind === "github") return GITHUB_ISSUER;
  if (kind === "facebook") return FACEBOOK_ISSUER;
  if (kind === "apple") return APPLE_ISSUER;
  return null;
}

/** An Apple developer identifier, such as a Team ID or a Key ID: 10 letters and digits. */
const appleIdentifierSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{10}$/, "An Apple Team ID or Key ID is 10 letters and digits");

/**
 * The Apple developer team and the Sign in with Apple key that sign the provider's client secret,
 * which the server makes itself from the key's private key (the `clientSecret` given).
 */
export const appleKeySchema = z
  .strictObject({
    teamId: appleIdentifierSchema.describe(
      "The Apple developer team's Team ID. A member's identity belongs to the team, so it can't change while sign-ins are linked.",
    ),
    keyId: appleIdentifierSchema.describe(
      "The Key ID of the Sign in with Apple key whose private key is the provider's `clientSecret`.",
    ),
  })
  .describe("The Apple team and key the server signs Apple's client secret with.");
export type AppleKey = z.infer<typeof appleKeySchema>;

/**
 * Which Microsoft accounts may sign in with a Microsoft provider: personal accounts only,
 * personal and work or school accounts, or the accounts of one organisation (its tenant).
 */
export const microsoftAccountChoices = [
  "personal",
  "personal-and-work-or-school",
  "one-organisation",
] as const;
export type MicrosoftAccountChoice = (typeof microsoftAccountChoices)[number];

/** A Microsoft Entra tenant ID, the organisation's Directory (tenant) ID: a GUID. */
export const microsoftTenantIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    "A tenant ID is the organisation's Directory (tenant) ID, a GUID",
  )
  .describe("The organisation's Directory (tenant) ID in Microsoft Entra, a GUID.");

export const microsoftAccountsSchema = z
  .strictObject({
    choice: z
      .enum(microsoftAccountChoices)
      .describe(
        "`personal`: personal Microsoft accounts only. `personal-and-work-or-school`: personal accounts and any organisation's work or school accounts. `one-organisation`: the work or school accounts of the organisation `tenantId` names.",
      ),
    tenantId: microsoftTenantIdSchema
      .nullable()
      .describe("The organisation's Directory (tenant) ID for `one-organisation`; null otherwise."),
  })
  .refine((accounts) => (accounts.choice === "one-organisation") === (accounts.tenantId !== null), {
    message: "A tenant ID is given for one organisation only",
    path: ["tenantId"],
  })
  .describe(
    "Which Microsoft accounts may sign in. It sets the provider's issuer, so it can't change while sign-ins are linked.",
  );
export type MicrosoftAccounts = z.infer<typeof microsoftAccountsSchema>;

/** What a round trip to a provider is for. */
export const ssoFlowPurposes = ["sign-in", "link", "confirm", "join"] as const;
export type SsoFlowPurpose = (typeof ssoFlowPurposes)[number];

/**
 * Why the callback sent the browser back with `?error=`: the page it lands on shows it.
 * - `sign-in-failed`: on /sign-in, for an unknown identity, a disabled provider or member, or
 *   anything else wrong with a sign-in, all alike.
 * - `already-linked`: on Sign-in methods or /join, the identity is linked to a member already.
 * - `not-linked`: on the page that asked for a recent sign-in, the identity isn't one of the
 *   member's linked sign-ins.
 * - `sso-failed`: the flow expired, was used, or the provider refused or failed.
 * - `invitation-invalid`, `username-taken`: on /join, the invitation can't be used any more, or the
 *   username was taken meanwhile.
 */
export const ssoCallbackErrors = [
  "sign-in-failed",
  "already-linked",
  "not-linked",
  "sso-failed",
  "invitation-invalid",
  "username-taken",
] as const;
export type SsoCallbackError = (typeof ssoCallbackErrors)[number];

export const SSO_PROVIDER_NAME_MAX_LENGTH = 60;

export const ssoProviderNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(SSO_PROVIDER_NAME_MAX_LENGTH)
  .describe("The provider's name, as the sign-in page's button shows it, 1–60 characters.");

/**
 * A generic OIDC provider's issuer: `https://`, with no query or fragment. Outside production a
 * loopback `http://` issuer is allowed too, which the server checks, for a local test provider.
 */
export const ssoIssuerSchema = z
  .url()
  .max(512)
  .refine((value) => {
    // Refinements run even after `.url()` failed, so a value that isn't a URL fails here too.
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.search === "" &&
      url.hash === ""
    );
  }, "An issuer is an https:// URL with no query or fragment")
  .describe(
    "The provider's issuer, exactly as its discovery document names it: an `https://` URL with no query or fragment.",
  );

const clientIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .describe("The client ID the provider issued for this instance.");

const clientSecretSchema = z
  .string()
  .min(1)
  .max(1024)
  .describe("The client secret the provider issued; write-only, stored sealed, never answered.");

const applePrivateKeySchema = z
  .string()
  .min(1)
  .max(1024)
  .describe(
    "The Sign in with Apple key's private key, the whole `.p8` file (PEM); write-only, stored sealed, never answered.",
  );

/** A path on this instance to go back to after the provider, such as `/settings/sign-in`. */
export const returnToSchema = z
  .string()
  .max(1024)
  .regex(/^\/(?![/\\])[^\s]*$/)
  .describe("A path on this instance to go back to afterwards, starting with a single `/`.");

/** An enabled provider, as the sign-in and join pages show it. */
export const enabledSsoProviderSchema = z
  .strictObject({
    id: ssoProviderIdSchema,
    kind: ssoProviderKindSchema,
    name: z.string().describe("The provider's name."),
  })
  .describe("An enabled SSO provider.");
export type EnabledSsoProvider = z.infer<typeof enabledSsoProviderSchema>;

/** A provider as an admin sees it in Settings › Sign-in; never its client secret. */
export const ssoProviderSchema = z
  .strictObject({
    id: ssoProviderIdSchema,
    kind: ssoProviderKindSchema,
    name: z.string().describe("The provider's name."),
    issuer: z.string().describe("The provider's issuer."),
    clientId: z.string().describe("The client ID."),
    clientSecretSet: z.boolean().describe("Whether a client secret is stored; never the secret."),
    enabled: z.boolean().describe("Whether members may sign in with it."),
    linkCount: z
      .number()
      .int()
      .nonnegative()
      .describe(
        "How many sign-ins are linked to it; while any are, it can't be removed and its issuer can't change, nor a Facebook or Microsoft provider's client ID.",
      ),
    microsoftAccounts: microsoftAccountsSchema
      .nullable()
      .describe("Which Microsoft accounts may sign in, for a Microsoft provider; null for others."),
    appleKey: appleKeySchema
      .nullable()
      .describe("The Apple team and key, for an Apple provider; null for others."),
    redirectUri: z.url().describe("The redirect URI to register with the provider."),
    createdAt: z.iso.datetime().describe("When the admin added it."),
    updatedAt: z.iso.datetime().describe("When it last changed."),
  })
  .describe("An SSO provider, set up by an admin.");
export type SsoProvider = z.infer<typeof ssoProviderSchema>;

export const ssoProvidersSettingsSchema = z
  .strictObject({
    providers: z.array(ssoProviderSchema).describe("Every provider, oldest first."),
    newProviderId: ssoProviderIdSchema.describe(
      "A fresh id for the next provider the admin adds, so its redirect URI is known before it is saved.",
    ),
    newRedirectUri: z
      .url()
      .describe("The redirect URI the provider added with `newProviderId` will have."),
  })
  .describe("The SSO providers, and what the next one added takes.");
export type SsoProvidersSettings = z.infer<typeof ssoProvidersSettingsSchema>;

const providerFields = {
  name: ssoProviderNameSchema,
  clientId: clientIdSchema,
  enabled: z.boolean().describe("Whether members may sign in with it."),
};

export const addSsoProviderSchema = z
  .discriminatedUnion("kind", [
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("google").describe("Google."),
        ...providerFields,
        clientSecret: clientSecretSchema,
      })
      .describe("A Google provider; its issuer is Google's."),
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("github").describe("GitHub."),
        ...providerFields,
        clientSecret: clientSecretSchema,
      })
      .describe("A GitHub provider; its issuer is GitHub's."),
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("facebook").describe("Facebook."),
        ...providerFields,
        clientSecret: clientSecretSchema,
      })
      .describe(
        "A Facebook provider, its client ID the app ID and its secret the app secret; its issuer is Facebook's.",
      ),
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("microsoft").describe("Microsoft."),
        ...providerFields,
        microsoftAccounts: microsoftAccountsSchema
          .default({ choice: "personal", tenantId: null })
          .describe("Which Microsoft accounts may sign in; personal accounts only when left out."),
        clientSecret: clientSecretSchema,
      })
      .describe(
        "A Microsoft provider, its client ID the app registration's Application (client) ID; its issuer follows `microsoftAccounts`.",
      ),
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("apple").describe("Apple."),
        ...providerFields,
        appleKey: appleKeySchema,
        clientSecret: applePrivateKeySchema,
      })
      .describe(
        "An Apple provider, its client ID the Services ID; its issuer is Apple's. The server signs Apple's client secret with the key's private key.",
      ),
    z
      .strictObject({
        id: ssoProviderIdSchema.describe("The `newProviderId` the settings answered."),
        kind: z.literal("oidc").describe("A generic OpenID Connect provider."),
        ...providerFields,
        issuer: ssoIssuerSchema,
        clientSecret: clientSecretSchema,
      })
      .describe("A generic OIDC provider, checked by discovery at its issuer."),
  ])
  .describe("The provider to add.");
export type AddSsoProvider = z.infer<typeof addSsoProviderSchema>;

export const changeSsoProviderSchema = z
  .strictObject({
    ...providerFields,
    issuer: ssoIssuerSchema
      .optional()
      .describe(
        "A generic OIDC provider's new issuer, checked by discovery; left out, it stays. The other kinds' issuers never change this way.",
      ),
    microsoftAccounts: microsoftAccountsSchema
      .optional()
      .describe(
        "A Microsoft provider's new choice of accounts, which changes its issuer; left out, it stays. Only for a Microsoft provider.",
      ),
    appleKey: appleKeySchema
      .optional()
      .describe(
        "An Apple provider's new team and key; left out, they stay. Only for an Apple provider. A new Key ID needs its private key as `clientSecret`.",
      ),
    clientSecret: clientSecretSchema
      .optional()
      .describe(
        "A new client secret, or an Apple provider's new private key; left out, the stored one stays.",
      ),
  })
  .describe("The provider's settings; the kind never changes.");
export type ChangeSsoProvider = z.infer<typeof changeSsoProviderSchema>;

export const ssoStartedSchema = z
  .strictObject({
    url: z
      .url()
      .describe(
        "The provider's page to send the browser to, with `location.assign`; the flow's cookie is set.",
      ),
  })
  .describe("Where the browser goes next.");
export type SsoStarted = z.infer<typeof ssoStartedSchema>;

const providerParamsSchema = z.strictObject({ providerId: ssoProviderIdSchema });
const memberLinkParamsSchema = z.strictObject({
  memberId: memberIdSchema,
  linkId: ssoLinkIdSchema,
});

const startedResponse = { 200: ssoStartedSchema } as const;

/** The media type of a provider's `form_post` answer. */
export const SSO_FORM_POST_MEDIA_TYPE = "application/x-www-form-urlencoded";

const callbackResponse = {
  303: noContent("The browser goes to the page `Location` names."),
} as const;
const callbackResponseHeaders = {
  303: z
    .strictObject({ location: z.string().describe("A path on this instance.") })
    .describe("Where the browser goes."),
} as const;

export const ssoRoutes = {
  listEnabledSsoProviders: defineRoute({
    method: "get",
    path: "/api/v1/sso/providers",
    operationId: "listEnabledSsoProviders",
    description: "Answers the enabled SSO providers, which the sign-in and join pages offer.",
    access: "public",
    responses: {
      200: z
        .strictObject({
          providers: z.array(enabledSsoProviderSchema).describe("Oldest first."),
          googleAccountSignIn: z
            .boolean()
            .optional()
            .describe(
              "Whether the native app may sign in with a phone Google account (`signInWithGoogleAccount`): the publisher's Google client is set and a Google provider is enabled. A server older than it leaves it out, which means no.",
            ),
        })
        .describe("The enabled providers."),
    },
  }),
  startSsoSignIn: defineRoute({
    method: "post",
    path: "/api/v1/sso/:providerId/start",
    operationId: "startSsoSignIn",
    description:
      "Starts signing in with an enabled provider: sets the flow's cookie for 10 minutes and answers the provider's page to go to. Limited per address.",
    access: "public",
    request: {
      params: providerParamsSchema,
      body: z
        .strictObject({
          sharedDevice: z
            .boolean()
            .default(false)
            .describe("This is a shared device: the session ends sooner."),
          returnTo: returnToSchema.optional(),
        })
        .describe("How the session starts."),
    },
    responses: startedResponse,
  }),
  completeSsoFlow: defineRoute({
    method: "get",
    path: "/api/v1/sso/:providerId/callback",
    operationId: "completeSsoFlow",
    description:
      "Where the provider sends the browser back. Checks the flow's cookie, state, PKCE and nonce, finishes the sign-in, link, confirmation or join once, and redirects to the page it is for, with `?error=` from `ssoCallbackErrors` when it failed.",
    access: "public",
    request: {
      params: providerParamsSchema,
      query: z
        .looseObject({
          code: z.string().max(4096).optional().describe("The authorization code."),
          state: z.string().max(512).optional().describe("The state the flow sent."),
          iss: z.string().max(512).optional().describe("The issuer, when the provider sends it."),
          error: z.string().max(256).optional().describe("The provider's error, if it refused."),
          posted: z
            .string()
            .max(128)
            .optional()
            .describe(
              "The one-time reference `receiveSsoFormPost` gave the answer a provider posted; the answer is read from the flow instead of the query.",
            ),
        })
        .describe("What the provider sends back."),
    },
    responses: callbackResponse,
    responseHeaders: callbackResponseHeaders,
  }),
  receiveSsoFormPost: defineRoute({
    method: "post",
    path: "/api/v1/sso/:providerId/callback",
    operationId: "receiveSsoFormPost",
    description:
      "Where a provider that answers with `response_mode=form_post`, such as Apple, posts its answer from its own site. Keeps the answer with the open flow whose state it names, reading no cookie, and redirects the browser to `completeSsoFlow` on this instance with a one-time `posted` reference, so the flow's SameSite=Lax cookie comes along (docs/accounts-and-access/decisions/0030-apple-sign-in.md).",
    access: "public",
    crossSiteForm: true,
    request: {
      params: providerParamsSchema,
      stream: {
        mediaType: SSO_FORM_POST_MEDIA_TYPE,
        description:
          "The provider's answer as form fields: `code`, `state`, `error`, and Apple's `user` on a first sign-in.",
      },
    },
    responses: callbackResponse,
    responseHeaders: callbackResponseHeaders,
  }),
  startSsoJoin: defineRoute({
    method: "post",
    path: "/api/v1/invitations/accept/sso/start",
    operationId: "startSsoJoin",
    description:
      "Starts joining with an enabled provider instead of a password: the invitation, username and display name are kept with the flow, and the callback creates the member with the invitation's role. An unusable invitation is `invitation-invalid`, a taken username `username-taken`.",
    access: "public",
    request: {
      body: z
        .strictObject({
          token: invitationTokenSchema,
          providerId: ssoProviderIdSchema,
          username: usernameSchema,
          displayName: displayNameSchema,
        })
        .describe("The invitation, the provider and the new member's details."),
    },
    responses: startedResponse,
  }),
  startSsoConfirm: defineRoute({
    method: "post",
    path: "/api/v1/session/confirm/sso/start",
    operationId: "startSsoConfirm",
    description:
      "Starts confirming the signed-in member with one of their linked providers; the callback renews the session's recent sign-in.",
    access: "member",
    request: {
      body: z
        .strictObject({ providerId: ssoProviderIdSchema, returnTo: returnToSchema.optional() })
        .describe("The provider, and the page to go back to."),
    },
    responses: startedResponse,
  }),
  startOwnSsoLink: defineRoute({
    method: "post",
    path: "/api/v1/account/sso-links/start",
    operationId: "startOwnSsoLink",
    description:
      "Starts linking a sign-in with an enabled provider to the caller; the callback refuses an identity linked already.",
    access: "member",
    recentSignIn: true,
    request: {
      body: z.strictObject({ providerId: ssoProviderIdSchema }).describe("The provider to link."),
    },
    responses: startedResponse,
  }),
  unlinkOwnSso: defineRoute({
    method: "delete",
    path: "/api/v1/account/sso-links/:linkId",
    operationId: "unlinkOwnSso",
    description:
      "Unlinks one of the caller's SSO sign-ins. While it is their only way of signing in, it is `last-sign-in-method`. Ends no session.",
    access: "member",
    recentSignIn: true,
    request: { params: z.strictObject({ linkId: ssoLinkIdSchema }) },
    responses: { 204: noContent("The sign-in is unlinked.") },
  }),
  listMemberSsoLinks: defineRoute({
    method: "get",
    path: "/api/v1/members/:memberId/sso-links",
    operationId: "listMemberSsoLinks",
    description:
      "Answers a member's SSO sign-ins, to a Parent who manages them: a Child's, or an admin for anyone.",
    access: "parent",
    request: { params: z.strictObject({ memberId: memberIdSchema }) },
    responses: {
      200: z
        .strictObject({ links: z.array(ssoLinkSchema).describe("Oldest first.") })
        .describe("The member's SSO sign-ins."),
    },
  }),
  unlinkMemberSso: defineRoute({
    method: "delete",
    path: "/api/v1/members/:memberId/sso-links/:linkId",
    operationId: "unlinkMemberSso",
    description:
      "Unlinks one of a managed member's SSO sign-ins. Their last way of signing in is `last-sign-in-method`.",
    access: "parent",
    recentSignIn: true,
    request: { params: memberLinkParamsSchema },
    responses: { 204: noContent("The sign-in is unlinked.") },
  }),
  getSsoProviderSettings: defineRoute({
    method: "get",
    path: "/api/v1/settings/sso-providers",
    operationId: "getSsoProviderSettings",
    description: "Answers every SSO provider, never a client secret, and the next one's id.",
    access: "admin",
    responses: { 200: ssoProvidersSettingsSchema },
  }),
  addSsoProvider: defineRoute({
    method: "post",
    path: "/api/v1/settings/sso-providers",
    operationId: "addSsoProvider",
    description:
      "Adds an SSO provider. A generic OIDC issuer is checked by discovery, `sso-discovery-failed` when it doesn't answer as itself; an issuer the family has already, or an Apple private key that isn't a P-256 key, is `validation-failed`.",
    access: "admin",
    recentSignIn: true,
    request: { body: addSsoProviderSchema },
    responses: { 201: ssoProviderSchema },
  }),
  changeSsoProvider: defineRoute({
    method: "put",
    path: "/api/v1/settings/sso-providers/:providerId",
    operationId: "changeSsoProvider",
    description:
      "Changes an SSO provider. Disabling is always allowed. While sign-ins are linked, a new issuer (or a Microsoft provider's new choice of accounts) is `sso-issuer-locked`, a Facebook or Microsoft provider's new client ID is `sso-client-id-locked`, as their subjects are scoped to the client ID, and an Apple provider's new Team ID is `sso-team-id-locked`, as its subjects are scoped to the team. An Apple provider's new Key ID without its private key, or a private key that isn't a P-256 key, is `validation-failed`.",
    access: "admin",
    recentSignIn: true,
    request: { params: providerParamsSchema, body: changeSsoProviderSchema },
    responses: { 200: ssoProviderSchema },
  }),
  removeSsoProvider: defineRoute({
    method: "delete",
    path: "/api/v1/settings/sso-providers/:providerId",
    operationId: "removeSsoProvider",
    description:
      "Removes an SSO provider. While sign-ins are linked to it, it is `sso-provider-in-use`: disable it instead.",
    access: "admin",
    recentSignIn: true,
    request: { params: providerParamsSchema },
    responses: { 204: noContent("The provider is removed.") },
  }),
} as const;
