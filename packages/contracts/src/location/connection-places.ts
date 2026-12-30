import { z } from "zod";
import { connectionIdSchema } from "../connection-id.ts";
import { defineRoute } from "../route.ts";
import { placeIconSchema, placeIdSchema, placeParamsSchema, placeSchema } from "./places.ts";
import { LOCATION_MODULE_KEY, locationMemberIdSchema, sendForSchema } from "./routes.ts";

/**
 * What a connection such as Home Assistant learns of the places a Parent ticked for it
 * (docs/integrations/decisions/0008-places-for-connections.md).
 */
export const memberAtPlaceStates = ["at", "not-at", "unknown"] as const;
export type MemberAtPlaceState = (typeof memberAtPlaceStates)[number];

const memberAtPlaceSchema = z
  .strictObject({
    placeId: placeIdSchema,
    state: z
      .enum(memberAtPlaceStates)
      .describe("Whether the member is there: `at`, `not-at` or `unknown`, and nothing else."),
  })
  .describe("One ticked place, and whether the member is there.");

const tickedPlaceSchema = z
  .strictObject({
    id: placeIdSchema,
    name: z.string().describe("The place's name."),
    icon: placeIconSchema,
  })
  .describe("A place a Parent ticked for connections.");

export const placesForConnectionsSchema = z
  .strictObject({
    places: z.array(tickedPlaceSchema).describe("The ticked places only, by name."),
    members: z
      .array(
        z
          .strictObject({
            memberId: locationMemberIdSchema,
            places: z.array(memberAtPlaceSchema).describe("Every ticked place, none left out."),
          })
          .describe("A member who lets connections know."),
      )
      .describe("Only the members who let connections know."),
  })
  .describe("The ticked places, and which of them each member who chose it is at.");
export type PlacesForConnections = z.infer<typeof placesForConnectionsSchema>;

/** Why every place is `unknown`, the first that applies; connections never get it. */
export const connectionsUnknownReasons = [
  "no-place-ticked",
  "view-only",
  "not-sharing",
  "no-app",
  "app-too-old",
  "waiting-for-phone",
  "location-off",
  "no-recent-position",
] as const;
export type ConnectionsUnknownReason = (typeof connectionsUnknownReasons)[number];

export const connectionsChoiceSchema = z
  .strictObject({
    mayKnow: z
      .boolean()
      .describe("Whether connections may know which ticked places the member is at."),
    withoutSharing: z
      .boolean()
      .describe("Whether the member's phone may send for it while they don't share."),
    whileNobodySees: z
      .boolean()
      .optional()
      .describe(
        "Whether the yes also covers times when location is on and nobody sees the member. It replaces `withoutSharing`, which stays beside it with the same value; left out by an older server.",
      ),
    decidedBy: z
      .enum(["member", "parent"])
      .describe("Who chooses: the member, or a Parent for a Child without control."),
    connections: z
      .array(
        z
          .strictObject({
            id: connectionIdSchema,
            name: z.string().describe("The connection's name."),
          })
          .describe("A connection."),
      )
      .describe("The connections and webhooks that ask for it now."),
    places: z.array(tickedPlaceSchema).describe("The ticked places, by name."),
    told: z
      .array(memberAtPlaceSchema)
      .nullable()
      .describe("What connections are told now; null while the choice is off."),
    unknownBecause: z
      .enum(connectionsUnknownReasons)
      .nullable()
      .describe(
        "Why every place is `unknown`. Null otherwise; a place that is `unknown` then is one the position isn't precise enough for.",
      ),
  })
  .describe("A member's choice whether connections may know which ticked places they are at.");
export type ConnectionsChoice = z.infer<typeof connectionsChoiceSchema>;

export const setConnectionsChoiceSchema = z
  .strictObject({
    mayKnow: z
      .boolean()
      .describe(
        "Whether connections may know. A member's own yes also lets their phone send for it without sharing.",
      ),
  })
  .describe("The choice to set.");

const childParamsSchema = z.strictObject({
  memberId: locationMemberIdSchema.describe("A Child without control of their own location."),
});

/** Each member's choice, the tick on a place, and what a phone sends for. */
export const locationConnectionRoutes = {
  getOwnConnectionsChoice: defineRoute({
    method: "get",
    path: "/api/v1/location/connections/me",
    operationId: "getOwnConnectionsChoice",
    description:
      "Gives the caller's choice whether connections may know which ticked places they are at, and what is told now. A Child without control reads it too.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: connectionsChoiceSchema },
  }),
  setOwnConnectionsChoice: defineRoute({
    method: "put",
    path: "/api/v1/location/connections/me",
    operationId: "setOwnConnectionsChoice",
    description:
      "Sets the caller's choice. A yes also lets their phone send for it without sharing; a no works at once. A Child without control is `child-without-control`, and a yes from a session signed in as a shared device is `shared-device`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: setConnectionsChoiceSchema },
    responses: { 200: connectionsChoiceSchema },
  }),
  getConnectionsChoiceOf: defineRoute({
    method: "get",
    path: "/api/v1/location/connections/:memberId",
    operationId: "getConnectionsChoiceOf",
    description:
      "Gives the choice of a Child without control, for a Parent. Any other caller or member is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: childParamsSchema },
    responses: { 200: connectionsChoiceSchema },
  }),
  setConnectionsChoiceOf: defineRoute({
    method: "put",
    path: "/api/v1/location/connections/:memberId",
    operationId: "setConnectionsChoiceOf",
    description:
      "Sets the choice of a Child without control, for a Parent; the Child is told when it changes. It never covers sending without sharing. Any other caller or member is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: childParamsSchema, body: setConnectionsChoiceSchema },
    responses: { 200: connectionsChoiceSchema },
  }),
  tickPlaceForConnections: defineRoute({
    method: "put",
    path: "/api/v1/location/places/:placeId/connections",
    operationId: "tickPlaceForConnections",
    description:
      "Lets connections know who is at the place; Parents only, anyone else is `forbidden`. The members who let connections know are told. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema },
    responses: { 200: placeSchema.describe("The place as it is now.") },
  }),
  untickPlaceForConnections: defineRoute({
    method: "delete",
    path: "/api/v1/location/places/:placeId/connections",
    operationId: "untickPlaceForConnections",
    description:
      "Connections no longer learn of the place at all; Parents only, anyone else is `forbidden`. The members who let connections know are told. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema },
    responses: { 200: placeSchema.describe("The place as it is now.") },
  }),
  setSendingPhone: defineRoute({
    method: "put",
    path: "/api/v1/location/sending/phone",
    operationId: "setSendingPhone",
    description:
      "Reports what this phone can send its location for beside sharing, and asks what to send for now; only the mobile app calls it, at start and whenever a choice changes. It replaces `/location/reminders/phone`, which older apps call.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    appOnly: true,
    request: {
      body: z
        .strictObject({
          canSendFor: z
            .array(z.string().max(40).describe("A purpose, such as `connections`."))
            .max(20)
            .describe(
              "What the app on this phone can send for; one the server doesn't know is ignored.",
            ),
        })
        .describe("What the phone can do."),
    },
    responses: {
      200: z.strictObject({ sendFor: sendForSchema }).describe("What the phone is to do."),
    },
  }),
} as const;

/** What a connection reads; not one of the module's routes, as it answers with Location off too. */
export const placesForConnectionsRoutes = {
  getPlacesForConnections: defineRoute({
    method: "get",
    path: "/api/v1/integrations/places",
    operationId: "getPlacesForConnections",
    description:
      "Tells a connection that may know which of the ticked places each member who chose it is at; without the ability it is `connection-ability-needed`. A place that isn't ticked, or a member who hasn't chosen it, isn't in the answer, by name or as a count. With Location switched off, everyone is `unknown` everywhere.",
    access: "connection",
    responses: { 200: placesForConnectionsSchema },
  }),
} as const;
