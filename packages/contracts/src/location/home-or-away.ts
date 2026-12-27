import { z } from "zod";
import { connectionIdSchema } from "../connection-id.ts";
import { defineRoute } from "../route.ts";
import { placeParamsSchema, placeSchema } from "./places.ts";
import { LOCATION_MODULE_KEY, locationMemberIdSchema } from "./routes.ts";

/**
 * Home or away, all a connection such as Home Assistant learns of where a member is
 * (docs/integrations/home-assistant.md#home-or-away).
 */
export const homeOrAwayStates = ["home", "away", "unknown"] as const;
export type HomeOrAway = (typeof homeOrAwayStates)[number];

export const homeOrAwaySchema = z
  .enum(homeOrAwayStates)
  .describe("Whether a member is home: `home`, `away` or `unknown`, and nothing else.");

/** Why connections are told `unknown`, which only the member, or the Parent who chooses, reads. */
export const homeOrAwayUnknownReasons = [
  "not-sharing",
  "paused",
  "shares-with-nobody",
  "no-home",
  "location-off",
  "no-recent-position",
  "position-not-precise",
] as const;
export type HomeOrAwayUnknownReason = (typeof homeOrAwayUnknownReasons)[number];

export const whoIsHomeSchema = z
  .strictObject({
    members: z
      .array(
        z
          .strictObject({ memberId: locationMemberIdSchema, state: homeOrAwaySchema })
          .describe("A member who chose to share it."),
      )
      .describe("Only the members who chose to share it."),
    everyoneOut: z
      .boolean()
      .describe(
        "Whether at least one member shares it and every one of them is `away`. Someone who doesn't share it may still be home.",
      ),
  })
  .describe("Who is home, of the members who chose to share it.");
export type WhoIsHome = z.infer<typeof whoIsHomeSchema>;

export const homeOrAwayChoiceSchema = z
  .strictObject({
    connectionsMayKnow: z
      .boolean()
      .describe("Whether connections may know when the member is home; false until chosen."),
    decidedBy: z
      .enum(["member", "parent"])
      .describe("Who chooses: the member, or a Parent for a Child without control."),
    state: homeOrAwaySchema.nullable().describe("What connections are told now; null while off."),
    unknownBecause: z
      .enum(homeOrAwayUnknownReasons)
      .nullable()
      .describe("Why they are told `unknown`; null for any other state. Connections never get it."),
    connections: z
      .array(
        z
          .strictObject({
            id: connectionIdSchema,
            name: z.string().describe("The connection's name."),
          })
          .describe("A connection."),
      )
      .describe("The connections that may know who is home now."),
  })
  .describe("A member's choice \"Connections may know when I'm home\".");
export type HomeOrAwayChoice = z.infer<typeof homeOrAwayChoiceSchema>;

export const setHomeOrAwayChoiceSchema = z
  .strictObject({
    connectionsMayKnow: z
      .boolean()
      .describe("Whether connections may know when the member is home."),
  })
  .describe("The choice to set.");

const childParamsSchema = z.strictObject({
  memberId: locationMemberIdSchema.describe("A Child without control of their own location."),
});

/** Each member's choice, and which place is Home (docs/integrations/api.md#routes). */
export const locationHomeOrAwayRoutes = {
  getOwnHomeOrAway: defineRoute({
    method: "get",
    path: "/api/v1/location/home-or-away/me",
    operationId: "getOwnHomeOrAway",
    description:
      "Gives the caller's choice whether connections may know when they are home, what is told now, and which connections there are. A Child without control reads it too.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: homeOrAwayChoiceSchema },
  }),
  setOwnHomeOrAway: defineRoute({
    method: "put",
    path: "/api/v1/location/home-or-away/me",
    operationId: "setOwnHomeOrAway",
    description:
      "Sets the caller's choice. Turning it off works at once: connections no longer get the caller in any answer or event. A Child without control is `child-without-control`: a Parent chooses.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: setHomeOrAwayChoiceSchema },
    responses: { 200: homeOrAwayChoiceSchema },
  }),
  getHomeOrAwayOf: defineRoute({
    method: "get",
    path: "/api/v1/location/home-or-away/:memberId",
    operationId: "getHomeOrAwayOf",
    description:
      "Gives the choice of a Child without control, for a Parent. Any other caller or member is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: childParamsSchema },
    responses: { 200: homeOrAwayChoiceSchema },
  }),
  setHomeOrAwayOf: defineRoute({
    method: "put",
    path: "/api/v1/location/home-or-away/:memberId",
    operationId: "setHomeOrAwayOf",
    description:
      "Sets the choice of a Child without control, for a Parent; the Child is told when it changes. Any other caller or member is `forbidden`; an unknown or removed member is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { params: childParamsSchema, body: setHomeOrAwayChoiceSchema },
    responses: { 200: homeOrAwayChoiceSchema },
  }),
  markLocationHome: defineRoute({
    method: "put",
    path: "/api/v1/location/places/:placeId/home",
    operationId: "markLocationHome",
    description:
      "Marks the place as the family's Home, in place of any other; Parents only, anyone else is `forbidden`. The members who let connections know when they are home are told. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema },
    responses: { 200: placeSchema.describe("The place as it is now.") },
  }),
  unmarkLocationHome: defineRoute({
    method: "delete",
    path: "/api/v1/location/places/:placeId/home",
    operationId: "unmarkLocationHome",
    description:
      "Takes the Home mark off the place, so everyone is `unknown` to connections; Parents only, anyone else is `forbidden`. A place that isn't Home stays as it is. An unknown place is `not-found`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: { params: placeParamsSchema },
    responses: { 200: placeSchema.describe("The place as it is now.") },
  }),
} as const;

/**
 * What a connection reads (docs/integrations/api.md#which-routes-a-connection-may-call). Not one of
 * the module's routes: with Location switched off it still answers, with everyone `unknown`.
 */
export const whoIsHomeRoutes = {
  getWhoIsHome: defineRoute({
    method: "get",
    path: "/api/v1/integrations/home-or-away",
    operationId: "getWhoIsHome",
    description:
      "Tells a connection with \"Know who is home\" whether each member who chose to share it is home; without the ability it is `connection-ability-needed`. A member who hasn't chosen it isn't in the answer, by name or as a count. With Location switched off, everyone is `unknown`.",
    access: "connection",
    responses: { 200: whoIsHomeSchema },
  }),
} as const;
