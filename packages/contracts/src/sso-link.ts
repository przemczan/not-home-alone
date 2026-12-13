import { z } from "zod";

/**
 * The SSO provider kinds and a member's linked sign-in, apart from the SSO routes (sso.ts), so the
 * sign-in methods list can name them without importing the routes.
 */
export const ssoProviderKinds = ["google", "github", "oidc"] as const;
export const ssoProviderKindSchema = z
  .enum(ssoProviderKinds)
  .describe("The kind of provider: Google, GitHub, or any generic OpenID Connect provider.");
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
        "The email the provider showed when it was linked, for display only; null if none.",
      ),
    createdAt: z.iso.datetime().describe("When it was linked."),
    lastUsedAt: z.iso.datetime().nullable().describe("When it last signed in; null if never."),
  })
  .describe("A sign-in with an SSO provider, linked to the member.");
export type SsoLink = z.infer<typeof ssoLinkSchema>;
