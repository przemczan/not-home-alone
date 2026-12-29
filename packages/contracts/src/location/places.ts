import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";
import { LOCATION_MODULE_KEY, locationMemberIdSchema } from "./routes.ts";

/** A place's radius, in metres (docs/location/decisions/0009-places-and-alerts.md). */
export const PLACE_RADIUS_MIN_M = 50;
export const PLACE_RADIUS_MAX_M = 1000;
export const PLACE_RADIUS_DEFAULT_M = 150;

export const PLACE_NAME_MAX_LENGTH = 80;

/** The most alerts one member's list holds: a place and a person each, well above a family's needs. */
export const PLACE_ALERTS_MAX = 1000;

/**
 * The icons a place can show on the map and in the lists (docs/location/places.md); `pin` by default.
 * The apps draw each as its own picture: pin, house, house with a heart, school, briefcase, dumbbell,
 * waves and shopping cart.
 */
export const placeIcons = [
  "pin",
  "home",
  "family-home",
  "school",
  "work",
  "sport",
  "swimming",
  "shopping",
] as const;
export type PlaceIcon = (typeof placeIcons)[number];
export const PLACE_ICON_DEFAULT: PlaceIcon = "pin";

export const placeIconSchema = z
  .enum(placeIcons)
  .describe("The place's icon on the map and in the lists, one of eight.");

export const placeIdSchema = z.uuid().describe("A place's id.");

export const placeNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(PLACE_NAME_MAX_LENGTH)
  .describe("The place's name, 1–80 characters once trimmed; two places may share one.");

export const placeLatitudeSchema = z
  .number()
  .min(-90)
  .max(90)
  .describe("The pin's latitude, in degrees.");

export const placeLongitudeSchema = z
  .number()
  .min(-180)
  .max(180)
  .describe("The pin's longitude, in degrees.");

export const placeRadiusSchema = z
  .number()
  .int()
  .min(PLACE_RADIUS_MIN_M)
  .max(PLACE_RADIUS_MAX_M)
  .describe("The place's radius around the pin, in whole metres, 50 to 1000.");

export const placeSchema = z
  .strictObject({
    id: placeIdSchema,
    name: z.string().describe("The place's name."),
    latitude: z.number().describe("The pin's latitude, in degrees."),
    longitude: z.number().describe("The pin's longitude, in degrees."),
    radiusM: z.number().int().describe("The place's radius around the pin, in metres."),
    icon: placeIconSchema,
    createdBy: locationMemberIdSchema.describe(
      "The member who added it; a removed member's id stays, shown as removed.",
    ),
    connectionsMayKnow: z
      .boolean()
      .optional()
      .describe(
        "Whether a Parent ticked it, so connections may know who is there; left out by an older server.",
      ),
  })
  .describe("One of the family's places, which everyone with view or edit sees.");
export type Place = z.infer<typeof placeSchema>;

export const addPlaceSchema = z
  .strictObject({
    name: placeNameSchema,
    latitude: placeLatitudeSchema,
    longitude: placeLongitudeSchema,
    radiusM: placeRadiusSchema
      .optional()
      .describe("The radius in metres, 50 to 1000; 150 when left out."),
    icon: placeIconSchema.optional().describe("The place's icon; `pin` when left out."),
  })
  .describe("A place to add, by its pin.");
export type AddPlace = z.infer<typeof addPlaceSchema>;

export const changePlaceSchema = z
  .strictObject({
    name: placeNameSchema.optional(),
    latitude: placeLatitudeSchema.optional(),
    longitude: placeLongitudeSchema.optional(),
    radiusM: placeRadiusSchema.optional(),
    icon: placeIconSchema.optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "Give at least one field to change.",
  })
  .describe("The fields to change, at least one; a field left out stays as it is.");
export type ChangePlace = z.infer<typeof changePlaceSchema>;

export const placeAlertSchema = z
  .strictObject({
    placeId: placeIdSchema,
    memberId: locationMemberIdSchema.describe("The member the caller is told about."),
    onArrive: z.boolean().describe("Whether the caller is told when the member arrives."),
    onLeave: z.boolean().describe("Whether the caller is told when the member leaves."),
  })
  .describe("One of the caller's alerts: a place and a person, arrive, leave or both.");
export type PlaceAlert = z.infer<typeof placeAlertSchema>;

export const placeAlertsSchema = z
  .strictObject({
    alerts: z
      .array(placeAlertSchema)
      .max(PLACE_ALERTS_MAX)
      .describe(
        "The caller's alerts, at most one per place and person; one with neither on is the same as none.",
      ),
  })
  .describe("The caller's own arrive and leave alerts; only the caller gets them.");
export type PlaceAlerts = z.infer<typeof placeAlertsSchema>;

export const placeParamsSchema = z.strictObject({ placeId: placeIdSchema });

/** The Location module's places and alerts routes (docs/location/api.md#routes, › Places). */
export const locationPlaceRoutes = {
  listLocationPlaces: defineRoute({
    method: "get",
    path: "/api/v1/location/places",
    operationId: "listLocationPlaces",
    description: "Lists the family's places, which everyone with view or edit sees.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          places: z.array(placeSchema).describe("The places, by name."),
        })
        .describe("The family's places."),
    },
  }),
  addLocationPlace: defineRoute({
    method: "post",
    path: "/api/v1/location/places",
    operationId: "addLocationPlace",
    description:
      "Adds a place by its pin, with a radius of 50 to 1000 metres, 150 when left out, and an icon, `pin` when left out. It turns on no alerts, for its creator or anyone else.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { body: addPlaceSchema },
    responses: { 201: placeSchema.describe("The place added.") },
  }),
  changeLocationPlace: defineRoute({
    method: "patch",
    path: "/api/v1/location/places/:placeId",
    operationId: "changeLocationPlace",
    description:
      "Renames a place, moves its pin, changes its radius or its icon, each field on its own. Who is inside it now follows at once, without alerts. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema, body: changePlaceSchema },
    responses: { 200: placeSchema.describe("The place as it is now.") },
  }),
  deleteLocationPlace: defineRoute({
    method: "delete",
    path: "/api/v1/location/places/:placeId",
    operationId: "deleteLocationPlace",
    description:
      "Deletes a place for the whole family, with everyone's alerts for it. Only its creator, a Parent or an admin may; anyone else is `forbidden`. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema },
    responses: { 204: noContent("The place is deleted.") },
  }),
  getLocationPlaceAlerts: defineRoute({
    method: "get",
    path: "/api/v1/location/place-alerts",
    operationId: "getLocationPlaceAlerts",
    description:
      "Gives the caller's own arrive and leave alerts. An alert about a member who doesn't share with the caller now is kept, and sends nothing until they share again.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: placeAlertsSchema },
  }),
  setLocationPlaceAlerts: defineRoute({
    method: "put",
    path: "/api/v1/location/place-alerts",
    operationId: "setLocationPlaceAlerts",
    description:
      "Replaces the caller's alerts with the whole list. An unknown place is `not-found`; a member without view or edit on location, a removed or unknown one, or the caller is `location-member-not-allowed`; a place and person named twice is `validation-failed`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: placeAlertsSchema },
    responses: { 200: placeAlertsSchema.describe("The caller's alerts now.") },
  }),
} as const;
