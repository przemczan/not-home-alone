import { z } from "zod";
import { languages } from "@nothomealone/translations";
import { defineRoute } from "./route.ts";

export const languageSchema = z.enum(languages).describe("A UI language, as an ISO 639-1 code.");

export const healthSchema = z
  .strictObject({ status: z.literal("ok") })
  .describe("The server is up and answering.");

export const instanceSchema = z
  .strictObject({
    defaultLanguage: languageSchema.describe(
      "The language the instance was set up in, which a member starts in.",
    ),
  })
  .describe("What anyone may know about the instance before signing in.");

export type Instance = z.infer<typeof instanceSchema>;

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
    description: "Answers the instance's default language, which the app shows before sign-in.",
    access: "public",
    responses: { 200: instanceSchema },
  }),
} as const;
