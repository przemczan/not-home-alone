import { z } from "zod";
import { defineRoute } from "../route.ts";
import { locationMemberIdSchema } from "./routes.ts";

/**
 * What is left of home or away, which `/integrations/places` replaced: an integration that still
 * reads it shows its members as unknown, never away
 * (docs/integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user).
 */
export const whoIsHomeSchema = z
  .strictObject({
    members: z
      .array(
        z
          .strictObject({
            memberId: locationMemberIdSchema,
            state: z.enum(["home", "away", "unknown"]).describe("Always `unknown`."),
          })
          .describe("A member who lets connections know."),
      )
      .describe("Only the members who let connections know."),
    everyoneOut: z.boolean().describe("Always false."),
  })
  .describe("The answer home or away ended with: everyone is `unknown`.");
export type WhoIsHome = z.infer<typeof whoIsHomeSchema>;

export const whoIsHomeRoutes = {
  getWhoIsHome: defineRoute({
    method: "get",
    path: "/api/v1/integrations/home-or-away",
    operationId: "getWhoIsHome",
    description:
      "Ended: read `/api/v1/integrations/places` instead. For an integration that isn't updated yet it still answers a connection that may know, with every member who chose it `unknown` and `everyoneOut` false; without the ability it is `connection-ability-needed`.",
    access: "connection",
    responses: { 200: whoIsHomeSchema },
  }),
} as const;
