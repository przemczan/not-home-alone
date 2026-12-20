import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";
import { LOCATION_MEMBER_LIST_MAX, LOCATION_MODULE_KEY, locationMemberIdSchema } from "./routes.ts";

/**
 * The check-in texts the app offers, fixed and with no free text (docs/location/design/location.html,
 * "What the design assumed"); each is shown in the reader's language from `location:checkIn.texts`.
 */
export const checkInTexts = ["arrived", "on-my-way", "home", "left", "ok"] as const;
export type CheckInText = (typeof checkInTexts)[number];

export const checkInSchema = z
  .strictObject({
    text: z.enum(checkInTexts).describe("Which of the fixed check-in texts the member sends."),
    recipientIds: z
      .array(locationMemberIdSchema)
      .min(1)
      .max(LOCATION_MEMBER_LIST_MAX)
      .describe("The members told, each with view or edit on location, never the sender."),
    position: z
      .strictObject({
        latitude: z.number().min(-90).max(90).describe("Degrees."),
        longitude: z.number().min(-180).max(180).describe("Degrees."),
        accuracyM: z.number().nonnegative().describe("The fix's accuracy radius, in metres."),
        recordedAt: z.iso.datetime().describe("When the phone took the fix."),
      })
      .describe("Where the member is, as the phone took it for this check-in."),
    postToChat: z
      .boolean()
      .describe("Whether it is also posted to the family chat, for everyone in it to read."),
  })
  .describe("A check-in from the phone.");
export type CheckIn = z.infer<typeof checkInSchema>;

/** The Location module's check-in route (docs/location/api.md, › Check-ins). */
export const locationCheckInRoutes = {
  sendLocationCheckIn: defineRoute({
    method: "post",
    path: "/api/v1/location/check-ins",
    operationId: "sendLocationCheckIn",
    description:
      "Sends a check-in: the `check-in` notification to each member picked, with the text, the position and its place name, and, with `postToChat`, a message in the family chat. Only the mobile app calls it. A recipient without view or edit on location, removed, unknown or the caller is `location-member-not-allowed`. With `postToChat`, the family chat switched off is `module-switched-off` (409) and no edit on it `module-permission-too-low`; nothing is sent then. It stores nothing of its own.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    request: { body: checkInSchema },
    responses: { 201: noContent("The check-in is sent.") },
  }),
} as const;
