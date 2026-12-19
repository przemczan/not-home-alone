import { z } from "zod";
import { languages } from "@nothomealone/translations";
import { binary, defineRoute, noContent } from "./route.ts";

export const languageSchema = z.enum(languages).describe("A UI language, as an ISO 639-1 code.");

export const healthSchema = z
  .strictObject({ status: z.literal("ok").describe("Always `ok` while the server answers.") })
  .describe("The server is up and answering.");

export const instanceSchema = z
  .strictObject({
    defaultLanguage: languageSchema.describe(
      "The language the instance was set up in, which a member starts in.",
    ),
    demoMode: z
      .boolean()
      .optional()
      .describe(
        "Whether the instance runs in demo mode, for an app store's reviewers: no admin needs a second factor, and every page says it is a demo. The server's `DEMO_MODE` setting, never changed from the app. Always sent; left out only by a server older than demo mode, which never runs in it.",
      ),
  })
  .describe("What anyone may know about the instance before signing in.");

export type Instance = z.infer<typeof instanceSchema>;

export const apiMetaSchema = z
  .strictObject({
    apiVersions: z
      .array(
        z.strictObject({
          version: z
            .string()
            .regex(/^v[0-9]+$/)
            .describe("The version's name, which its paths start with: `v1` serves `/api/v1/...`."),
          sunset: z.iso
            .date()
            .optional()
            .describe(
              "The version's earliest retirement date, present once the next version exists; until then it has none.",
            ),
        }),
      )
      .describe("The API versions the server speaks, oldest first; a retired one is left out."),
    release: z.string().describe("The server's release, such as `1.4.0`."),
    appPasskeys: z
      .boolean()
      .describe(
        "Whether the native app may use passkeys natively, through Credential Manager: the server is on https, serves `/.well-known/assetlinks.json` naming the app, accepts the app's passkeys and has `startAppPasskeySignIn`. Left out by an older server; false or left out, the app uses passkeys in the browser.",
      ),
  })
  .describe("Which API versions the server speaks, its release, and what the app may do with it.");

export type ApiMeta = z.infer<typeof apiMetaSchema>;

const openApiEtagHeader = z.string().describe("The file's strong ETag, from its contents' hash.");

/** The platform's own routes, which every module's routes build on. */
export const platformRoutes = {
  health: defineRoute({
    method: "get",
    path: "/api/v1/health",
    operationId: "getHealth",
    description: "Answers whether the server is up, for monitoring and the installer's checks.",
    access: "public",
    responses: { 200: healthSchema },
  }),
  instance: defineRoute({
    method: "get",
    path: "/api/v1/instance",
    operationId: "getInstance",
    description:
      "Answers the instance's default language, which the app shows before sign-in, and whether it runs in demo mode.",
    access: "public",
    responses: { 200: instanceSchema },
  }),
  meta: defineRoute({
    method: "get",
    path: "/api/meta",
    operationId: "getApiMeta",
    description:
      "Answers the API versions the server speaks and its release, outside every version, so an app can check before signing in whether it speaks one of them, and tell the member to update the app or the server when it doesn't.",
    access: "public",
    responses: { 200: apiMetaSchema },
  }),
  openApiFile: defineRoute({
    method: "get",
    path: "/api/v1/openapi.json",
    operationId: "getOpenApiFile",
    description:
      "Answers this version's OpenAPI file, the one in the repository the release was built from, which documents every route and field of the version. HEAD answers the same headers without the file; a matching `If-None-Match` answers 304.",
    access: "public",
    request: {
      headers: z.object({
        "if-none-match": z
          .string()
          .optional()
          .describe("ETags of copies the caller holds, or `*`; one matching answers 304."),
      }),
    },
    responses: {
      200: binary({ mediaType: "application/json", description: "The OpenAPI 3.1 file." }),
      304: noContent("The caller's copy is the file."),
    },
    responseHeaders: {
      200: z.object({ etag: openApiEtagHeader }),
      304: z.object({ etag: openApiEtagHeader }),
    },
  }),
} as const;
