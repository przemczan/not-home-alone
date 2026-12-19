import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const LOCATION_MODULE_KEY = "location";

/** The most members one list of the sharing settings names, well above a family's size. */
export const LOCATION_MEMBER_LIST_MAX = 100;

export const locationMemberIdSchema = z.uuid().describe("A member's id.");
export const temporaryShareIdSchema = z
  .uuid()
  .describe('The id of a "Share my location for a while".');

const memberListSchema = z.array(locationMemberIdSchema).max(LOCATION_MEMBER_LIST_MAX);

export const temporaryShareSchema = z
  .strictObject({
    id: temporaryShareIdSchema,
    memberIds: memberListSchema
      .min(1)
      .describe("The members who see the caller for that time, each with view or edit."),
    from: z.iso.datetime().describe("When it started."),
    until: z.iso
      .datetime()
      .nullable()
      .describe('When it ends; null for "until I stop", which only deleting it ends.'),
  })
  .describe("A \"Share my location for a while\" of the caller's that hasn't ended yet.");
export type TemporaryShare = z.infer<typeof temporaryShareSchema>;

export const locationSharingSchema = z
  .strictObject({
    shareWith: memberListSchema.describe(
      "The members the caller chose to share with. For a Child without control, only the other Children chosen: they always share with every Parent.",
    ),
    pausedUntil: z.iso
      .datetime()
      .nullable()
      .describe("Until when the caller's sharing is paused; null while not paused."),
    stopped: z.boolean().describe("Whether the caller stopped sharing until they switch it on."),
    temporaryShares: z
      .array(temporaryShareSchema)
      .describe("The caller's \"Share my location for a while\" that haven't ended, oldest first."),
    checkInRecipients: memberListSchema.describe(
      "The members the caller's check-ins go to unless they pick others.",
    ),
    decidesOwnLocation: z
      .boolean()
      .optional()
      .describe(
        'For a Child only: whether a Parent let them decide about their own location ("Decides about their own location").',
      ),
    noticeShown: z
      .boolean()
      .describe("Whether the app showed the one-time notice that the caller's sharing started."),
  })
  .describe("The caller's own sharing settings (docs/location/spec.md#who-sees-whom).");
export type LocationSharing = z.infer<typeof locationSharingSchema>;

export const changeLocationSharingSchema = z
  .strictObject({
    shareWith: locationSharingSchema.shape.shareWith,
    pausedUntil: z.iso
      .datetime()
      .nullable()
      .describe("Pause sharing until this moment; null, or a moment passed, for no pause."),
    stopped: z
      .boolean()
      .describe("Stop sharing until switched on again; a stop leaves no pause to come back to."),
    checkInRecipients: locationSharingSchema.shape.checkInRecipients,
  })
  .describe("The caller's sharing settings, whole.");
export type ChangeLocationSharing = z.infer<typeof changeLocationSharingSchema>;

export const createTemporaryShareSchema = z
  .strictObject({
    memberIds: temporaryShareSchema.shape.memberIds,
    until: z.iso
      .datetime()
      .nullable()
      .describe('When it ends, in the future; null for "until I stop".'),
  })
  .describe('A "Share my location for a while" to start now.');
export type CreateTemporaryShare = z.infer<typeof createTemporaryShareSchema>;

export const locationControlSchema = z
  .strictObject({
    decidesOwnLocation: z
      .boolean()
      .describe("Whether the Child decides about their own location from now on."),
  })
  .describe('A Child\'s "Decides about their own location".');

/** The Location module's routes that 14.1 builds: the sharing settings (docs/location/api.md#routes). */
export const locationRoutes = {
  getLocationSharing: defineRoute({
    method: "get",
    path: "/api/v1/location/sharing",
    operationId: "getLocationSharing",
    description:
      "Gives the caller's own sharing settings: whom they share with, a pause or stop, their temporary shares, their default check-in recipients, and for a Child whether they decide about their own location.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: locationSharingSchema },
  }),
  changeLocationSharing: defineRoute({
    method: "put",
    path: "/api/v1/location/sharing",
    operationId: "changeLocationSharing",
    description:
      "Replaces the caller's sharing settings. A member without view or edit on location, a removed or unknown one, or the caller in a list is `location-member-not-allowed`. A Child without control may change only whom among the other Children they share with and their check-in recipients: pausing or stopping is `child-without-control`, and the Parents in `shareWith` are left out, as they always see the Child. From a session signed in as a shared device, switching sharing on or sharing with anyone new is `shared-device`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { body: changeLocationSharingSchema },
    responses: { 200: locationSharingSchema.describe("The caller's sharing settings now.") },
  }),
  createTemporaryShare: defineRoute({
    method: "post",
    path: "/api/v1/location/temporary-shares",
    operationId: "createTemporaryShare",
    description:
      'Starts a "Share my location for a while" with the members picked, until a moment or until the caller stops it. A member without view or edit on location, a removed or unknown one, or the caller is `location-member-not-allowed`; an end not in the future is `validation-failed`; from a session signed in as a shared device, `shared-device`.',
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { body: createTemporaryShareSchema },
    responses: { 201: temporaryShareSchema.describe("The temporary share started.") },
  }),
  deleteTemporaryShare: defineRoute({
    method: "delete",
    path: "/api/v1/location/temporary-shares/:shareId",
    operationId: "deleteTemporaryShare",
    description:
      "Ends one of the caller's \"Share my location for a while\" now; one of another member's, or one that ended, is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: z.strictObject({ shareId: temporaryShareIdSchema }) },
    responses: { 204: noContent("The temporary share ended.") },
  }),
  markLocationNoticeShown: defineRoute({
    method: "post",
    path: "/api/v1/location/sharing/notice-shown",
    operationId: "markLocationNoticeShown",
    description:
      "Records that the app showed the caller the one-time notice that their sharing started, and with whom. Only the mobile app calls it.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    responses: { 204: noContent("The notice is recorded as shown.") },
  }),
  setLocationControl: defineRoute({
    method: "put",
    path: "/api/v1/location/members/:childId/control",
    operationId: "setLocationControl",
    description:
      "Sets a Child's \"Decides about their own location\"; Parents only. Handing it over keeps the Child sharing with every Parent until they change it, and tells every other Parent; taking it back tells the Child and every other Parent. A caller who isn't a Parent, or a member who isn't a Child, is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: {
      params: z.strictObject({ childId: locationMemberIdSchema }),
      body: locationControlSchema,
    },
    responses: { 204: noContent("The setting is as asked.") },
  }),
} as const;
