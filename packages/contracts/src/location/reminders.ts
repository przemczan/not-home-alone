import { z } from "zod";
import { resolvedLinkSchema, storedLinkSchema } from "../links.ts";
import { defineRoute, noContent } from "../route.ts";
import { placeIcons, placeIdSchema } from "./places.ts";
import { LOCATION_MODULE_KEY, locationMemberIdSchema } from "./routes.ts";

export const REMINDER_TEXT_MAX_LENGTH = 200;

/** The most reminders one member has set at a time; those that came already don't count. */
export const REMINDERS_SET_MAX = 100;

export const reminderIdSchema = z.uuid().describe("A reminder's id.");

export const reminderTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(REMINDER_TEXT_MAX_LENGTH)
  .describe("What to be reminded of, 1–200 characters once trimmed.");

export const reminderMoments = ["arrive", "leave"] as const;
export type ReminderMoment = (typeof reminderMoments)[number];

const reminderWhenSchema = z
  .enum(reminderMoments)
  .describe("Whether it comes when the person arrives at the place, or leaves it.");

export const reminderRepeats = ["once", "every-time"] as const;
export type ReminderRepeat = (typeof reminderRepeats)[number];

const reminderRepeatSchema = z
  .enum(reminderRepeats)
  .describe("Whether it comes once, or every time.");

/** The kinds of place a reminder can cover: every icon but the plain pin, which says no kind. */
export const reminderPlaceKinds = placeIcons.filter((icon) => icon !== "pin");
export type ReminderPlaceKind = (typeof reminderPlaceKinds)[number];

export const reminderPlaceSchema = z
  .discriminatedUnion("kind", [
    z
      .strictObject({
        kind: z.literal("place").describe("One saved place."),
        placeId: placeIdSchema,
      })
      .describe("One of the family's places; its id stays after the place is deleted."),
    z
      .strictObject({
        kind: z.literal("any").describe("Any place of a kind."),
        icon: z
          .enum(reminderPlaceKinds)
          .describe("The icon the places share, never the plain `pin`."),
      })
      .describe("Any of the family's places with the icon, those added later included."),
  ])
  .describe("Where it comes: one place, or any place with the same icon.");
export type ReminderPlace = z.infer<typeof reminderPlaceSchema>;

/** The list's three groups, in the order the apps show them. */
export const reminderGroups = ["not-working", "set", "came"] as const;
export type ReminderGroup = (typeof reminderGroups)[number];

/**
 * Why a reminder can't work now (docs/location/reminders.md#when-it-cant-work). About another
 * person it says no more than the caller's map does.
 */
export const reminderNotWorkingReasons = [
  "place-deleted",
  "no-place-of-the-kind",
  "view-only",
  "phone-location-off",
  "phone-permission-missing",
  "own-location-not-used",
  "waiting-for-phone",
  "app-too-old",
  "no-android-phone",
  "shared-device",
  "person-paused",
  "person-not-sharing",
  "person-not-shown",
  "person-location-off",
] as const;
export type ReminderNotWorkingReason = (typeof reminderNotWorkingReasons)[number];

export const reminderNotWorkingSchema = z
  .strictObject({
    reason: z
      .enum(reminderNotWorkingReasons)
      .describe(
        "`place-deleted`: the place was deleted. `no-place-of-the-kind`: no place has the icon now. About the caller: `view-only`: they only have view now; `phone-location-off` and `phone-permission-missing`: what their phone last reported; `own-location-not-used`: their location is paused or off; `waiting-for-phone`: their phone hasn't been in touch since it was needed; `app-too-old`: their app doesn't know own reminders; `no-android-phone`: none of their phones can send for them; `shared-device`: the same, asked from a shared device, which never sends. About someone else, as the map shows them: `person-paused`, `person-not-sharing`, `person-location-off`, and `person-not-shown` when it shows nothing.",
      ),
    pausedUntil: z.iso
      .datetime()
      .optional()
      .describe(
        "For `person-paused`: until when, as the map says. For `own-location-not-used`: until when the caller's location is paused; left out while it is off.",
      ),
  })
  .describe("Why the reminder can't come now.");
export type ReminderNotWorking = z.infer<typeof reminderNotWorkingSchema>;

export const reminderSchema = z
  .strictObject({
    id: reminderIdSchema,
    text: z.string().describe("What to be reminded of."),
    memberId: locationMemberIdSchema.describe(
      "Who arrives or leaves: the caller, or someone who shares with them.",
    ),
    when: reminderWhenSchema,
    place: reminderPlaceSchema,
    repeat: reminderRepeatSchema,
    link: resolvedLinkSchema
      .nullable()
      .describe("The linked item as the caller sees it now; null without one."),
    group: z
      .enum(reminderGroups)
      .describe(
        "Where the list shows it: `not-working` with a reason, `set`, or `came` for a one-time reminder that was used.",
      ),
    setAt: z.iso
      .datetime()
      .describe("When it was set, set again, or changed in who, when or where."),
    lastCameAt: z.iso.datetime().nullable().describe("When it last came; null if it never has."),
    notWorking: reminderNotWorkingSchema
      .nullable()
      .describe("Why it can't work now; null while it can, and once a one-time reminder came."),
  })
  .describe("One of the caller's own reminders at a place, which only they see.");
export type Reminder = z.infer<typeof reminderSchema>;

/** Why "Use my location for my own reminders" can't be switched on. */
export const ownLocationBlocks = ["view-only", "child-without-control", "shared-device"] as const;
export type OwnLocationBlock = (typeof ownLocationBlocks)[number];

export const ownLocationForRemindersSchema = z
  .strictObject({
    on: z
      .boolean()
      .describe(
        "Whether the caller's location is on, so their own reminders can come. Always false for a Child without control, who has no switch and whose reminders come anyway.",
      ),
    blockedBy: z
      .enum(ownLocationBlocks)
      .nullable()
      .describe(
        "Why the caller can't switch it on here, or null when they can: `view-only`, they can't send their location; `child-without-control`, they always share, so need no switch; `shared-device`, this session never sends a location.",
      ),
  })
  .describe(
    "Whether the caller's location is on, as apps from before the one location switch read it.",
  );
export type OwnLocationForReminders = z.infer<typeof ownLocationForRemindersSchema>;

export const reminderListSchema = z
  .strictObject({
    reminders: z
      .array(reminderSchema)
      .describe(
        "The caller's reminders by group: not working, set, then came; in each, the newest first.",
      ),
    ownLocation: ownLocationForRemindersSchema,
  })
  .describe("The caller's own reminders at a place, and the switch they need.");
export type ReminderList = z.infer<typeof reminderListSchema>;

export const addReminderSchema = z
  .strictObject({
    text: reminderTextSchema,
    memberId: locationMemberIdSchema.describe(
      "Who arrives or leaves: the caller, or someone their map shows them.",
    ),
    when: reminderWhenSchema,
    place: reminderPlaceSchema,
    repeat: reminderRepeatSchema.optional().describe("Once or every time; `once` when left out."),
    link: storedLinkSchema
      .optional()
      .describe("An item to open from the reminder, which the caller may open now."),
  })
  .describe("A reminder to add, for the caller alone.");
export type AddReminder = z.infer<typeof addReminderSchema>;

export const changeReminderSchema = z
  .strictObject({
    text: reminderTextSchema.optional(),
    memberId: addReminderSchema.shape.memberId.optional(),
    when: reminderWhenSchema.optional(),
    place: reminderPlaceSchema.optional(),
    repeat: reminderRepeatSchema.optional(),
    link: storedLinkSchema.nullable().optional().describe("Another item to link; null for none."),
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "Give at least one field to change.",
  })
  .describe("The fields to change, at least one; a field left out stays as it is.");
export type ChangeReminder = z.infer<typeof changeReminderSchema>;

const reminderParamsSchema = z.strictObject({ reminderId: reminderIdSchema });

/** The Location module's reminder routes (docs/location/api.md#routes, › Reminders). */
export const locationReminderRoutes = {
  listLocationReminders: defineRoute({
    method: "get",
    path: "/api/v1/location/reminders",
    operationId: "listLocationReminders",
    description:
      "Lists the caller's own reminders at a place, each with why it can't work now, and their switch for using their location. Nobody else can read them.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: reminderListSchema },
  }),
  addLocationReminder: defineRoute({
    method: "post",
    path: "/api/v1/location/reminders",
    operationId: "addLocationReminder",
    description:
      "Adds a reminder for the caller. One about themselves needs edit: with view it is `module-permission-too-low`. A person the caller's map doesn't show is `location-member-not-allowed`, an unknown place `not-found`, a link the caller may not open, a private note's included, `validation-failed` with the reason `link-not-available`, and one more than 100 set `too-many-reminders`. It may be added while it can't work.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: addReminderSchema },
    responses: { 201: reminderSchema.describe("The reminder added.") },
  }),
  changeLocationReminder: defineRoute({
    method: "patch",
    path: "/api/v1/location/reminders/:reminderId",
    operationId: "changeLocationReminder",
    description:
      "Changes one of the caller's reminders, each field on its own, refused as adding is; a person, place or link sent as it already is isn't checked again. A new person, moment or place counts as setting it now. One that came stays so until it is set again. An unknown reminder, or another member's, is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: reminderParamsSchema, body: changeReminderSchema },
    responses: { 200: reminderSchema.describe("The reminder as it is now.") },
  }),
  deleteLocationReminder: defineRoute({
    method: "delete",
    path: "/api/v1/location/reminders/:reminderId",
    operationId: "deleteLocationReminder",
    description:
      "Deletes one of the caller's reminders, or clears one that came, with its notifications. It can be restored for a day. An unknown one, or another member's, is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: reminderParamsSchema },
    responses: { 204: noContent("The reminder is deleted.") },
  }),
  restoreLocationReminder: defineRoute({
    method: "post",
    path: "/api/v1/location/reminders/:reminderId/restore",
    operationId: "restoreLocationReminder",
    description:
      "Brings back a reminder the caller deleted or cleared, as it was, for Undo; its notifications stay gone. One that isn't deleted is answered as it is. An unknown one, or another member's, is `not-found`, and one more than 100 set is `too-many-reminders`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: reminderParamsSchema },
    responses: { 200: reminderSchema.describe("The reminder as it is now.") },
  }),
  setLocationReminderAgain: defineRoute({
    method: "post",
    path: "/api/v1/location/reminders/:reminderId/set-again",
    operationId: "setLocationReminderAgain",
    description:
      "Sets one of the caller's reminders again after it came, from now on. One about themselves needs edit. One already set is answered as it is. An unknown one, or another member's, is `not-found`, and one more than 100 set is `too-many-reminders`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: reminderParamsSchema },
    responses: { 200: reminderSchema.describe("The reminder as it is now.") },
  }),
  setOwnLocationForReminders: defineRoute({
    method: "put",
    path: "/api/v1/location/reminders/own-location",
    operationId: "setOwnLocationForReminders",
    description:
      "For apps from before the one location switch; newer ones call `PUT /location/switch`. On turns the caller's location on with nobody seeing them, and changes nothing while it is on. While it is paused or off with someone chosen to see them, it is `location-off` (409). Off changes nothing. Switching it on from a session signed in as a shared device is `shared-device`, and for a Child without control `child-without-control`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: {
      body: z
        .strictObject({ on: z.boolean().describe("Whether it is on.") })
        .describe("The switch."),
    },
    responses: { 200: ownLocationForRemindersSchema.describe("The switch as it is now.") },
  }),
  setReminderPhone: defineRoute({
    method: "put",
    path: "/api/v1/location/reminders/phone",
    operationId: "setReminderPhone",
    description:
      "Reports whether this phone can send its location for the member's own reminders, and asks whether to send now; only the mobile app calls it, at start and whenever the reminders or the switch change. An app that never calls it counts as too old for them.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    request: {
      body: z
        .strictObject({
          canSend: z
            .boolean()
            .describe("Whether the app on this phone can send for own reminders at all."),
        })
        .describe("What the phone can do."),
    },
    responses: {
      200: z
        .strictObject({
          sendForOwnReminders: z
            .boolean()
            .describe(
              "Whether to send for the member's own reminders now, whether they share or not.",
            ),
        })
        .describe("What the phone is to do."),
    },
  }),
} as const;
