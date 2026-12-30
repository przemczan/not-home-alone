import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const LOCATION_MODULE_KEY = "location";

/** How many days of positions a family may keep (docs/location/data.md#history); 0 keeps the newest only. */
export const historyDayChoices = [0, 1, 7, 14, 30] as const;
export type HistoryDays = (typeof historyDayChoices)[number];

export const historyDaysSchema = z
  .union(historyDayChoices.map((days) => z.literal(days)))
  .describe("How many days of positions are kept; 0 keeps the newest only.");

/** The most members a list the caller sends names, well above a family's size. */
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

/**
 * The switch of a member's location: whether the app may use it at all
 * (docs/location/decisions/0012-one-location-switch.md).
 */
export const locationStates = ["on", "paused", "off"] as const;
export type LocationState = (typeof locationStates)[number];

const locationStateSchema = z.enum(locationStates);

export const locationSharingSchema = z
  .strictObject({
    location: locationStateSchema
      .optional()
      .describe(
        "The caller's location switch: `on`, also when nobody sees them, `paused` until `pausedUntil`, or `off`. Always `on` for a Child without control, who has no switch; left out by an older server.",
      ),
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
    historyDays: historyDaysSchema.describe(
      "How many days of positions the family keeps, as an admin set it; 0 keeps the newest only.",
    ),
    // As long as the family is: a limit here would refuse a large family its own settings.
    membersWithAccess: z
      .array(locationMemberIdSchema)
      .describe(
        "The other members with view or edit on Location, in no particular order: the only ones shareWith, a temporary share and checkInRecipients may add.",
      ),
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

export const changeLocationSwitchSchema = z
  .discriminatedUnion("to", [
    z
      .strictObject({
        to: z.literal("on").describe("Turns location on, or changes what it is on for."),
        shareWith: locationSharingSchema.shape.shareWith.describe(
          "Exactly the members who see the caller from now on, as the screen named them; empty for nobody.",
        ),
        temporaryShareIds: z
          .array(temporaryShareIdSchema)
          .max(LOCATION_MEMBER_LIST_MAX)
          .describe(
            "The temporary shares that go on; the caller's others end. One that ended already is ignored.",
          ),
        mayKnow: z
          .boolean()
          .optional()
          .describe(
            "Whether connections may know which ticked places the caller is at, also while nobody sees them; left out to leave the choice as it is.",
          ),
      })
      .describe("On, for the uses named."),
    z
      .strictObject({
        to: z.literal("paused").describe("Pauses every use of the caller's location."),
        until: z.iso.datetime().describe("When it is on again by itself, in the future."),
      })
      .describe("Paused until a moment."),
    z
      .strictObject({
        to: z.literal("off").describe("Stops every use of the caller's location."),
      })
      .describe("Off until turned on; who sees them then stays chosen."),
  ])
  .describe("Where the caller's location switch goes.");
export type ChangeLocationSwitch = z.infer<typeof changeLocationSwitchSchema>;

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

/** The most positions one upload carries (docs/location/decisions/0004-sending-and-offline-queue.md). */
export const LOCATION_UPLOAD_MAX = 100;

export const positionIdSchema = z
  .uuid()
  .describe("The position's id, made on the phone, so a position sent again is ignored.");

export const positionModes = ["still", "moving", "live"] as const;
export type PositionMode = (typeof positionModes)[number];

export const uploadedPositionSchema = z
  .strictObject({
    id: positionIdSchema,
    recordedAt: z.iso.datetime().describe("When the phone took the fix."),
    latitude: z
      .number()
      .describe("Degrees, as the phone gave them; one out of range is refused on its own."),
    longitude: z
      .number()
      .describe("Degrees, as the phone gave them; one out of range is refused on its own."),
    accuracyM: z.number().nonnegative().describe("The fix's accuracy radius, in metres."),
    mode: z.enum(positionModes).describe("The mode the phone took the fix in."),
    moving: z
      .boolean()
      .optional()
      .describe(
        "Whether the phone was moving then, also in `live` mode; left out when it doesn't know, and by an older app.",
      ),
    silentAtRest: z
      .boolean()
      .optional()
      .describe(
        "Whether the phone rests and sends nothing more until it moves, as an iPhone does, so its silence is expected; left out by a phone that goes on sending at rest, or can't wake once it moves.",
      ),
    batteryPercent: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullable()
      .describe("The phone's battery level then; null when the phone can't tell."),
  })
  .describe("One fix from the phone's queue.");
export type UploadedPosition = z.infer<typeof uploadedPositionSchema>;

/**
 * Why a position of an upload wasn't stored, while the rest were: a coordinate out of range, older
 * than the family's history, more than a few minutes ahead of the server's clock, or taken while
 * the member doesn't share.
 */
export const positionRefusals = [
  "latitude-out-of-range",
  "longitude-out-of-range",
  "too-old",
  "from-the-future",
  "not-sharing",
] as const;
export type PositionRefusal = (typeof positionRefusals)[number];

/**
 * Whether the member shares from the phone now: `on`, `paused` until a set time, or `off`, stopped
 * or sharing with nobody, so the phone stops its service.
 */
export const ownSharingStates = ["on", "paused", "off"] as const;
export type OwnSharingState = (typeof ownSharingStates)[number];

export const uploadPositionsSchema = z
  .strictObject({
    positions: z
      .array(uploadedPositionSchema)
      .min(1)
      .max(LOCATION_UPLOAD_MAX)
      .describe("The positions, oldest first."),
  })
  .describe("A batch of the phone's queue.");

/** What a phone may send its location for beside sharing. */
export const sendingPurposes = ["own-reminders", "connections"] as const;
export type SendingPurpose = (typeof sendingPurposes)[number];

export const sendForSchema = z
  .array(z.enum(sendingPurposes))
  .describe(
    "What to send for now, whether the member shares or not. An app ignores a purpose it doesn't know.",
  );

export const uploadPositionsResultSchema = z
  .strictObject({
    refused: z
      .array(
        z
          .strictObject({
            id: positionIdSchema,
            reason: z.enum(positionRefusals).describe("Why it wasn't stored."),
          })
          .describe("A position refused on its own."),
      )
      .describe("The positions not stored, each with why; the others were stored or known."),
    watched: z
      .boolean()
      .describe("Whether an open map shows the member, so the phone stays live 5 more minutes."),
    sharing: z.enum(ownSharingStates).describe("Whether the member shares now."),
    location: locationStateSchema
      .optional()
      .describe(
        "The member's location switch, whoever sees them: `on` with nobody is `off` in `sharing`. Left out by an older server.",
      ),
    sendForOwnReminders: z
      .boolean()
      .optional()
      .describe(
        "Whether the phone goes on sending for the member's own reminders, whatever `sharing` says; left out by an older server. An app that doesn't know it goes by `sharing` alone.",
      ),
    sendFor: sendForSchema.optional(),
  })
  .describe("What became of the upload.");
export type UploadPositionsResult = z.infer<typeof uploadPositionsResultSchema>;

/** What the phone sees of its own location. */
export const phoneStates = ["ok", "location-off", "permission-revoked"] as const;
export type PhoneState = (typeof phoneStates)[number];

/** What the caller is shown of a member on the map. */
export const memberLocationStates = ["sharing", "paused", "not-sharing", "location-off"] as const;
export type MemberLocationState = (typeof memberLocationStates)[number];

export const positionPlaceNameSchema = z
  .discriminatedUnion("kind", [
    z
      .strictObject({
        kind: z.literal("place").describe("Named after a family place."),
        placeId: z.uuid().describe("The place's id."),
        name: z.string().describe("The place's name."),
      })
      .describe("A family place the position lies in."),
    z
      .strictObject({
        kind: z.literal("near").describe("Named after the road and area near it."),
        road: z.string().nullable().describe("The nearest named road; null when none is near."),
        area: z.string().nullable().describe("The place it lies in, such as a district or town."),
      })
      .refine((near) => near.road !== null || near.area !== null, {
        message: "a road, an area or both",
      })
      .describe("The road and area it lies near, read from the map file's tiles."),
  ])
  .describe("Where the position lies, by name (docs/location/maps.md#place-names).");
export type PositionPlaceName = z.infer<typeof positionPlaceNameSchema>;

export const latestPositionSchema = z
  .strictObject({
    latitude: z.number().describe("Degrees."),
    longitude: z.number().describe("Degrees."),
    accuracyM: z.number().describe("The accuracy radius, in metres."),
    recordedAt: z.iso.datetime().describe("When the phone took the fix."),
    batteryPercent: z.number().int().nullable().describe("The phone's battery level then."),
    moving: z
      .boolean()
      .optional()
      .describe("Whether the phone was moving then; left out when it didn't say."),
    silentAtRest: z
      .boolean()
      .optional()
      .describe(
        "Whether the phone sends nothing more until it moves, so the position counts as old after 24 hours, not 2; left out when it didn't say.",
      ),
    placeName: positionPlaceNameSchema
      .nullable()
      .describe("The family place it lies in, or the road and area near it; null when neither."),
  })
  .describe("The member's newest position, kept past the family's history.");
export type LatestPosition = z.infer<typeof latestPositionSchema>;

export const locationMemberSchema = z
  .strictObject({
    memberId: locationMemberIdSchema,
    isYou: z
      .boolean()
      .describe(
        "Whether the member is the caller, shown with their own sharing state and newest position.",
      ),
    state: z.enum(memberLocationStates).describe("What the caller is shown of the member."),
    pausedUntil: z.iso.datetime().optional().describe("Until when, while `paused`."),
    location: locationStateSchema
      .optional()
      .describe("For the caller alone: their location switch; left out by an older server."),
    latest: latestPositionSchema
      .optional()
      .describe("Only for a member who shares with the caller, once they sent a position."),
  })
  .describe("A member on the caller's map.");
export type LocationMember = z.infer<typeof locationMemberSchema>;

export const historyPositionSchema = z
  .strictObject({
    recordedAt: z.iso.datetime().describe("When the phone took the fix."),
    latitude: z.number().describe("Degrees."),
    longitude: z.number().describe("Degrees."),
    accuracyM: z.number().describe("The accuracy radius, in metres."),
  })
  .describe("A position of the member's path.");
export type HistoryPosition = z.infer<typeof historyPositionSchema>;

const memberParamsSchema = z.strictObject({ memberId: locationMemberIdSchema });

/**
 * How long a map shows "Locating…" before "No answer yet", in seconds
 * (docs/location/decisions/0007-live-position-and-locate-now.md).
 */
export const LOCATE_ANSWER_WAIT_SECONDS = 60;

/** The Location module's routes (docs/location/api.md#routes). */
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
  changeLocationSwitch: defineRoute({
    method: "put",
    path: "/api/v1/location/switch",
    operationId: "changeLocationSwitch",
    description:
      "Turns the caller's location on, pauses it or turns it off. On stores exactly the people, temporary shares and connections choice given, at once. A member who can't be named is `location-member-not-allowed`, a pause that doesn't end in the future `validation-failed`. A Child without control has no switch: `child-without-control`. From a session signed in as a shared device, turning it on, or on sooner, is `shared-device`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { body: changeLocationSwitchSchema },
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
  getLocationControl: defineRoute({
    method: "get",
    path: "/api/v1/location/members/:childId/control",
    operationId: "getLocationControl",
    description:
      "Gives a Child's \"Decides about their own location\"; Parents only. A caller who isn't a Parent, or a member who isn't a Child, is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: z.strictObject({ childId: locationMemberIdSchema }) },
    responses: { 200: locationControlSchema.describe("The Child's setting now.") },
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
  uploadLocationPositions: defineRoute({
    method: "post",
    path: "/api/v1/location/positions",
    operationId: "uploadLocationPositions",
    description:
      "Stores a batch of the phone's positions; only the mobile app calls it. Each is sorted by when it was taken: while the caller shared, or for their own reminders alone, which nobody else ever sees; one taken for neither is refused as `not-sharing`. A position whose id is already stored is ignored, and one refused on its own is named in `refused` with why, while the rest are accepted. The answer says whether an open map shows the caller and whether they share now, so the phone stops its service when they paused or stopped elsewhere, and whether to go on sending for their own reminders.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    request: { body: uploadPositionsSchema },
    responses: { 200: uploadPositionsResultSchema },
  }),
  setLocationPhoneState: defineRoute({
    method: "put",
    path: "/api/v1/location/phone-state",
    operationId: "setLocationPhoneState",
    description:
      "Records what the phone sees of its own location, sent when it changes; only the mobile app calls it. For a Child without control, `location-off` and `permission-revoked` show on the map and tell every Parent who sees them.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    request: {
      body: z
        .strictObject({ state: z.enum(phoneStates).describe("What the phone sees now.") })
        .describe("The phone's state."),
    },
    responses: { 204: noContent("The state is recorded.") },
  }),
  listLocationMembers: defineRoute({
    method: "get",
    path: "/api/v1/location/members",
    operationId: "listLocationMembers",
    description:
      'Lists the members on the caller\'s map: each who shares with them, with their newest position, and each whose state they are shown ("Paused until …", "Not sharing", location off).',
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          members: z.array(locationMemberSchema).describe("The members, in no particular order."),
        })
        .describe("The caller's map."),
    },
  }),
  getLocationHistory: defineRoute({
    method: "get",
    path: "/api/v1/location/members/:memberId/history",
    operationId: "getLocationHistory",
    description:
      "Gives a member's positions between two instants, only from the times they shared with the caller and within the family's history, oldest first; the caller's own are all theirs. A member who doesn't share with the caller now is `not-shared-with-you`; `to` not after `from` is `validation-failed`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: {
      params: memberParamsSchema,
      query: z
        .strictObject({
          from: z.iso.datetime().describe("The first instant, such as the start of a day."),
          to: z.iso.datetime().describe("The instant it ends before, after `from`."),
        })
        .describe("The range."),
    },
    responses: {
      200: z
        .strictObject({
          positions: z.array(historyPositionSchema).describe("The positions, oldest first."),
        })
        .describe("The member's path."),
    },
  }),
  setLocationWatching: defineRoute({
    method: "put",
    path: "/api/v1/location/watching",
    operationId: "setLocationWatching",
    description:
      "Tells the server which members an open map shows, again every minute while it is open; a map that stops renewing is forgotten. A member's phone stays live while a map that may see them watches.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: {
      body: z
        .strictObject({ memberIds: memberListSchema.describe("The members the map shows.") })
        .describe("What the map shows."),
    },
    responses: { 204: noContent("Kept for the next minutes.") },
  }),
  locateLocationMember: defineRoute({
    method: "post",
    path: "/api/v1/location/members/:memberId/locate",
    operationId: "locateLocationMember",
    description:
      "\"Locate now\": asks the member's phone for a fresh position by a push of its own, outside quiet hours and the notification settings, which puts the phone in live mode for a few minutes. At most one per caller and member a minute, `rate-limited` past it. A member who doesn't share with the caller now, or the caller themselves, is `not-shared-with-you`; a member with no phone signed in to the app with push on is `no-phone-to-reach`, and the position updates when their phone next sends.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: memberParamsSchema },
    responses: { 202: noContent("The phone is asked; a newer position answers it.") },
  }),
  deleteLocationHistory: defineRoute({
    method: "delete",
    path: "/api/v1/location/members/:memberId/history",
    operationId: "deleteLocationHistory",
    description:
      "Deletes all of a member's positions, the newest included. Only the member themselves, or a Parent for a Child without control, which the audit log records; anyone else is `forbidden`. An unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: memberParamsSchema },
    responses: { 204: noContent("The history is deleted.") },
  }),
} as const;
