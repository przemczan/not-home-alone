import { z } from "zod";
import { defineRoute } from "./route.ts";

/** docs/product/decisions/0016-family-name.md: optional, 1–60 characters. */
export const FAMILY_NAME_MAX_LENGTH = 60;
/** The longest IANA time zone name is 32 characters; the rest only catches nonsense. */
const TIME_ZONE_MAX_LENGTH = 64;

/** The family's name as typed; empty, or only spaces, means the family has none. */
export const familyNameSchema = z
  .string()
  .trim()
  .max(FAMILY_NAME_MAX_LENGTH)
  .describe('The family\'s name, such as "Kowalscy", 1–60 characters; empty for none.');

/** An IANA time zone; the server refuses one it doesn't know. */
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(TIME_ZONE_MAX_LENGTH)
  .describe('An IANA time zone, such as "Europe/Warsaw", or "UTC".');

export const familyNameValueSchema = z
  .string()
  .nullable()
  .describe('The family\'s name; null when it has none, and the app shows "NotHomeAlone".');

export const familySchema = z
  .strictObject({
    name: familyNameValueSchema,
    timeZone: z
      .string()
      .describe(
        "The family's time zone, which new events and due times take; the server's until an admin sets it.",
      ),
  })
  .describe("The family's name and time zone.");

export type Family = z.infer<typeof familySchema>;

const familySettingsChangeSchema = z
  .strictObject({ name: familyNameSchema, timeZone: timeZoneSchema })
  .describe("The new name and time zone, both at once.");

export type FamilySettingsChange = z.infer<typeof familySettingsChangeSchema>;

/**
 * Settings › Family: the family name (product decision 0016) and time zone (accounts decision 0021).
 */
export const familySettingsRoutes = {
  getFamilySettings: defineRoute({
    method: "get",
    path: "/api/v1/settings/family",
    operationId: "getFamilySettings",
    description: "Answers the family's name and time zone. Admins only.",
    access: "admin",
    responses: { 200: familySchema },
  }),
  changeFamilySettings: defineRoute({
    method: "put",
    path: "/api/v1/settings/family",
    operationId: "changeFamilySettings",
    description:
      "Changes the family's name and time zone; a new time zone applies from then on. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: familySettingsChangeSchema },
    responses: { 200: familySchema.describe("The family's name and time zone as they are now.") },
  }),
} as const;
