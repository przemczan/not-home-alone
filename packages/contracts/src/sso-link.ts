import { z } from "zod";

/**
 * The SSO provider kinds and a member's linked sign-in, apart from the SSO routes (sso.ts), so the
 * sign-in methods list can name them without importing the routes.
 */
export const ssoProviderKinds = [
  "google",
  "github",
  "facebook",
  "microsoft",
  "apple",
  "oidc",
] as const;
export const ssoProviderKindSchema = z
  .enum(ssoProviderKinds)
  .describe(
    "The kind of provider: Google, GitHub, Facebook, Microsoft, Apple, or any generic OpenID Connect provider. A client reads a kind it doesn't know as a generic provider, as later servers may add kinds.",
  );
export type SsoProviderKind = z.infer<typeof ssoProviderKindSchema>;

export const ssoProviderIdSchema = z.uuid().describe("The SSO provider's id.");
export const ssoLinkIdSchema = z.uuid().describe("The linked sign-in's id.");

/** One of a member's SSO sign-ins. */
export const ssoLinkSchema = z
  .strictObject({
    id: ssoLinkIdSchema,
    providerId: ssoProviderIdSchema,
    providerKind: ssoProviderKindSchema,
    providerName: z.string().describe("The provider's name."),
    providerEnabled: z
      .boolean()
      .describe("Whether the provider is enabled; a disabled one's sign-in doesn't work for now."),
    email: z
      .string()
      .nullable()
      .describe(
        "The email the provider showed at its last sign-in; null if none. Sign-in never matches on it.",
      ),
    emailVerified: z
      .boolean()
      .describe(
        "Whether the provider marked the email verified, so the member may make it their account email without a confirmation link (docs/accounts-and-access/decisions/0027-confirmed-email.md).",
      ),
    createdAt: z.iso.datetime().describe("When it was linked."),
    lastUsedAt: z.iso.datetime().nullable().describe("When it last signed in; null if never."),
  })
  .describe("A sign-in with an SSO provider, linked to the member.");
export type SsoLink = z.infer<typeof ssoLinkSchema>;
